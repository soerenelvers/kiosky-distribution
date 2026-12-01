<?php

declare(strict_types=1);
namespace Kiosky\Core;

use RuntimeException;

/** Projects native CMS media into the shared API; never persists a parallel media catalogue. */
final class CmsMediaStateStore implements StateStore, StateSnapshotReader, PlayerHeartbeatStore
{
    private array $snapshot = ['folders'=>[], 'assets'=>[]];
    private array $references = [];
    private array $legacyMedia = [];
    private array $linkedMedia = [];
    private bool $migrationActive = false;
    private array $migrationAssets = [];
    private array $migrationFolders = [];
    private bool $readingMigration = false;
    private bool $lightweight = false;

    /** Request-local scope; it must not change user permissions or CAS baselines. */
    public function lightweight(bool $enabled): bool
    {
        $previous = $this->lightweight;
        $this->lightweight = $enabled;
        return $previous;
    }

    /** Resolve only media referenced by an already authorized player response. */
    public function playbackMedia(array $output): array
    {
        $ids=[];
        $collect=function(mixed $value)use(&$collect,&$ids):void{
            if(!is_array($value))return;
            if(is_string($value['mediaAssetId']??null))$ids[$value['mediaAssetId']]=true;
            foreach($value as $child)if(is_array($child))$collect($child);
        };
        $collect($output);
        if(!$ids)return $output;
        $assets=array_column([...($this->legacyMedia['mediaAssets']??[]),...$this->linkedMedia],null,'id');
        // Native adapters implement exact-ID lookups. Custom adapters retain compatibility.
        $native=method_exists($this->media,'readAssets')?$this->media->readAssets(array_keys($ids)):$this->media->read()['assets'];
        foreach($native as $asset)if(isset($ids[$asset['id']]))$assets[$asset['id']]=$asset;
        return $this->hydrate($output,$assets);
    }

    public function __construct(private readonly StateStore $store, private readonly MediaLibrary $media, private readonly bool $migrate = true, private readonly bool $hydrateMedia = true) {}

    public function exportAssetData(array $asset, int $maximumBytes = 20000000): string
    {
        if (str_starts_with((string)($asset['src'] ?? ''),'data:')) return $asset['src'];
        if (!method_exists($this->media,'exportAssetData')) throw new RuntimeException('Die CMS-Medienbibliothek unterstützt keinen Dateiexport.',422);
        return $this->media->exportAssetData($asset,$maximumBytes);
    }

    /** Only used after session/player authorization and an exact registered-font hash lookup. */
    public function registeredFontData(string $id): string
    {
        if(!method_exists($this->media,'registeredFontData'))throw new RuntimeException('Die registrierte Schriftdatei ist nicht verfügbar.',503);
        return $this->media->registeredFontData($id);
    }

    /** CustomerContent has already verified capability, ownership, and the immutable upload digest. */
    public function customerUploadData(array $file):string
    {
        CustomerVault::assertDelivery((int)$file['size']);
        if(!method_exists($this->media,'customerUploadData'))throw new RuntimeException('Die Originaldatei ist nicht verfügbar.',404);
        return $this->media->customerUploadData((string)$file['mediaAssetId'],(string)$file['hash'],(int)$file['size'],(string)$file['mime']);
    }

    public function snapshot():array
    {
        if(!$this->store instanceof StateSnapshotReader)throw new RuntimeException('Der Zustandsspeicher unterstützt keinen unabhängigen DWD-Konfigurationsabgleich.',503);
        // No media enumeration/migration and no change to the saving baseline.
        return $this->store->snapshot();
    }

    public function load(): array
    {
        $this->references = [];
        $state = $this->store->load();
        $this->linkedMedia=$state['externalMediaAssets'] ?? [];
        $this->legacyMedia = array_intersect_key($state, array_flip(['mediaFolders','mediaAssets']));
        // Machine control requests need stored content IDs, not a full CMS file inventory.
        if (!$this->hydrateMedia || $this->lightweight) return $state;
        $this->snapshot = $this->media->read();
        $legacyFolders = $state['mediaFolders'] ?? [];
        $legacyAssets = $state['mediaAssets'] ?? [];
        $state['mediaFolders'] = $this->merge($this->snapshot['folders'], $legacyFolders);
        $state['mediaAssets'] = $this->merge($this->snapshot['assets'], $legacyAssets);
        if ($this->migrate && !$this->readingMigration && ($legacyFolders || $legacyAssets)) {
            $this->persist($state);
            $this->snapshot = $this->media->read();
            $state['mediaFolders'] = $this->snapshot['folders'];
            $state['mediaAssets'] = $this->snapshot['assets'];
        }
        $state['mediaAssets']=[...$state['mediaAssets'],...$this->linkedMedia];
        return $this->hydrate($state, array_column($state['mediaAssets'], null, 'id'));
    }

    /** Preview/export must not trigger the historical automatic media migration. */
    public function loadForMigration(): array
    {
        $this->readingMigration = true;
        try { return $this->load(); }
        finally { $this->readingMigration = false; }
    }

    private function hydrate(mixed $value, array $assets,bool $preserveVideoTrim=false): mixed
    {
        if (!is_array($value)) return $value;
        foreach ($value as $key=>&$item) $item = $this->hydrate($item, $assets,$key==='advertisingVideo');
        unset($item);
        $asset = $assets[$value['mediaAssetId'] ?? ''] ?? null;
        if ($asset && empty($asset['deletedAt'])) {
            $value[array_key_exists('imageSrc',$value) ? 'imageSrc' : 'src'] = $asset['src'];
            if(!$preserveVideoTrim&&($value['eventVideoTrim']??false)!==true)foreach (['trimStart','trimEnd'] as $key) if (isset($asset['metadata'][$key])) $value[$key] = $asset['metadata'][$key];
        }
        return $value;
    }

    private function merge(array $native, array $legacy): array
    {
        $ids = array_column($native, 'id');
        return array_merge($native, array_values(array_filter($legacy, static fn(array $row): bool => !in_array($row['id'], $ids, true))));
    }

    public function save(array $state): void
    {
        if (!$this->migrate || $this->lightweight) {
            // Player heartbeats and viewer actions must never initiate a migration.
            unset($state['mediaFolders'], $state['mediaAssets']);
            $this->store->save(array_replace($state, $this->legacyMedia));
            return;
        }
        $this->persist($state);
    }

    public function saveHeartbeat(array $before, array $after): bool
    {
        return $this->store instanceof PlayerHeartbeatStore && $this->store->saveHeartbeat($before, $after);
    }

    public function saveMigration(array $state): void
    {
        $this->migrationActive=true;$this->migrationAssets=[];$this->migrationFolders=[];
        try{$this->persist($state);}catch(\Throwable $error){
            foreach(array_reverse($this->migrationAssets) as $id)try{$this->media->deleteAsset($id);}catch(\Throwable){}
            foreach(array_reverse($this->migrationFolders) as $id)try{$this->media->deleteFolder($id);}catch(\Throwable){}
            throw $error;
        }finally{$this->migrationActive=false;$this->migrationAssets=[];$this->migrationFolders=[];}
    }

    private function persist(array &$state): void
    {
        $folders = array_column($this->snapshot['folders'], null, 'id');
        $assets = array_column($this->snapshot['assets'], null, 'id');
        $removedFolders = array_column(array_filter($state['mediaFolders'] ?? [], static fn(array $row): bool => !empty($row['deletedAt'])), null, 'id');
        $state['mediaFolders'] = array_values(array_filter($state['mediaFolders'] ?? [], static fn(array $row): bool => empty($row['deletedAt'])));
        foreach ($state['mediaFolders'] as &$folder) {
            if (isset($removedFolders[$folder['parentId'] ?? ''])) $folder['parentId'] = $removedFolders[$folder['parentId']]['parentId'] ?? null;
        }
        unset($folder);
        foreach ($state['mediaAssets'] ?? [] as $key => $asset) {
            if (isset($removedFolders[$asset['folderId'] ?? ''])) $state['mediaAssets'][$key]['folderId'] = $removedFolders[$asset['folderId']]['parentId'] ?? null;
        }
        $pending = $state['mediaFolders'];
        $done = [];
        while ($pending) {
            $progress = false;
            foreach ($pending as $key => $folder) {
                $parent = $folder['parentId'] ?? null;
                if ($parent && !isset($folders[$parent]) && !isset($done[$parent])) continue;
                $oldId = $folder['id'];
                $folder = $this->resolveReferences($folder);
                if (!isset($folders[$oldId]) || $folder !== $folders[$oldId]) {
                    $saved = $this->media->saveFolder($folder);
                    $this->references[$oldId] = $saved['id'];
                    if($this->migrationActive&&!isset($folders[$saved['id']]))$this->migrationFolders[]=$saved['id'];
                }
                $done[$oldId] = true;
                unset($pending[$key]);
                $progress = true;
            }
            if (!$progress) throw new RuntimeException('Die Medienordner enthalten ungültige Elternverweise.', 422);
        }
        // Folder operations may change public URLs without changing file identities.
        foreach ($this->media->read()['assets'] as $native) {
            $previous = $assets[$native['id']] ?? null;
            if ($previous && $previous['src'] !== $native['src']) $this->references[$previous['src']] = $native['src'];
        }
        $linked=[];$linkedIds=array_column($this->linkedMedia,null,'id');
        foreach ($state['mediaAssets'] ?? [] as $asset) {
            if(isset($linkedIds[$asset['id']])){$linked[]=$asset;continue;}
            if($this->migrationActive&&!str_starts_with((string)($asset['src'] ?? ''),'data:')&&!isset($assets[$asset['id']])){$linked[]=$asset;continue;}
            $oldId = $asset['id'];
            if (isset($assets[$oldId]) && $asset === $assets[$oldId]) continue;
            $oldSrc = (string)($asset['src'] ?? '');
            $resolved = $this->resolveReferences($asset);
            if (str_starts_with($oldSrc,'data:')) $resolved['src'] = $oldSrc;
            $saved = $this->media->saveAsset($resolved,$this->migrationActive?128000000:20000000);
            if($this->migrationActive&&!isset($assets[$saved['id']]))$this->migrationAssets[]=$saved['id'];
            foreach($state['migrationMediaAliases'] ?? [] as $alias=>$targetId)if($targetId===$oldId)$this->references[$alias]=$saved['src'];
            $this->references[$oldId] = $saved['id'];
            if (isset($assets[$oldId]) && $assets[$oldId]['src'] !== $saved['src']) $this->references[$assets[$oldId]['src']] = $saved['src'];
            if ($oldSrc !== '' && $oldSrc !== $saved['src']) $this->references[$oldSrc] = $saved['src'];
        }
        foreach ($assets as $id => $asset) {
            if (!in_array($id, array_column($state['mediaAssets'] ?? [], 'id'), true)) $this->media->deleteAsset($id);
        }
        foreach ($folders as $id => $folder) {
            if (!in_array($id, array_column($state['mediaFolders'] ?? [], 'id'), true)) $this->media->deleteFolder($id);
        }
        $state = $this->resolveReferences($state);
        $state['externalMediaAssets']=$this->resolveReferences($linked);unset($state['migrationMediaAliases']);
        $stored = $state;
        unset($stored['mediaAssets'], $stored['mediaFolders']);
        $this->store->save($stored);
    }

    public function resolveReferences(mixed $value): mixed
    {
        if (is_string($value)) {
            if (isset($this->references[$value])) return $this->references[$value];
            if (str_starts_with($value, 'fal-folder:')) {
                foreach ($this->references as $old => $new) if ($old !== $new && str_starts_with($old, 'fal-folder:') && str_starts_with($value, $old)) return $new . substr($value, strlen($old));
            }
            return $value;
        }
        if (is_array($value)) foreach ($value as &$item) $item = $this->resolveReferences($item);
        return $value;
    }
}
