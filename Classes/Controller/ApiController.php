<?php

declare(strict_types=1);

namespace Kiosky\Kiosky\Controller;

use Kiosky\Kiosky\Service\ApiFactory;
use Kiosky\Kiosky\Security\PermissionService;
use Kiosky\Kiosky\Service\UpdateManager;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use TYPO3\CMS\Backend\Attribute\AsController;
use TYPO3\CMS\Core\Http\JsonResponse;

#[AsController]
final readonly class ApiController
{
    public function __construct(
        private ApiFactory $apiFactory,
        private PermissionService $permissions,
        private UpdateManager $updateManager,
    )
    {
    }

    public function handleRequest(ServerRequestInterface $request): ResponseInterface
    {
        $backendUser = $GLOBALS['BE_USER'];
        $configuredRole = (string)($backendUser->user['tx_kiosky_role'] ?? '');
        $role = $backendUser->isAdmin() ? 'administrator' : (in_array($configuredRole, ['administrator', 'manager', 'editor', 'event_editor', 'display_operator', 'designer', 'viewer', 'admin'], true)
            ? $configuredRole
            : 'viewer');
        if (!$this->permissions->isGranted(PermissionService::VIEW, $backendUser)) {
            return new JsonResponse(['error' => ['code' => 'FORBIDDEN', 'message' => 'Kiosky-Zugriff verweigert.']], 403);
        }
        $apiPath = (string)($request->getQueryParams()['path'] ?? '');
        if (!$this->permissions->isApiGranted($request->getMethod(), $apiPath, $backendUser)) {
            return new JsonResponse(['error' => ['code' => 'FORBIDDEN', 'message' => 'Für diese Kiosky-Aktion fehlt die TYPO3-Berechtigung.']], 403, ['Cache-Control' => 'no-store']);
        }
        if($apiPath==='/api/settings/dashboard-quick-actions'&&$request->getMethod()==='PUT'&&!is_array(json_decode((string)$request->getBody())->items??null))return new JsonResponse(['error'=>['message'=>'Bitte eine Liste von Schnellaktionen übergeben.']],422);
        $body = json_decode((string)$request->getBody(), true);
        $apiRole = match ($role) {
            'administrator', 'admin', 'manager' => 'admin',
            'editor', 'event_editor', 'display_operator' => 'editor',
            'designer' => 'designer',
            default => 'viewer',
        };
        $identity = [
            'id' => 'typo3:' . (string)$backendUser->user['uid'],
            'name' => (string)($backendUser->user['realName'] ?: $backendUser->user['username']),
            'email' => (string)($backendUser->user['email'] ?: $backendUser->user['username']),
            'role' => $apiRole,
            'canManageSettings' => $this->permissions->isGranted(PermissionService::MANAGE_SETTINGS, $backendUser),
        ];
        if (str_starts_with($apiPath, '/api/updates')) {
            if (!$this->permissions->isGranted(PermissionService::MANAGE_SETTINGS, $backendUser)) {
                return new JsonResponse(['error' => ['code' => 'FORBIDDEN', 'message' => 'Updates dürfen nur von TYPO3-Administratoren verwaltet werden.']], 403);
            }
            try {
                $update = match ([$request->getMethod(), $apiPath]) {
                    ['GET', '/api/updates/status'] => $this->updateManager->status(true),
                    ['POST', '/api/updates/check'] => $this->updateManager->check(),
                    ['POST', '/api/updates/install'] => $this->updateManager->install(),
                    default => null,
                };
                return $update === null
                    ? new JsonResponse(['error' => ['code' => 'NOT_FOUND', 'message' => 'Update-Endpunkt nicht gefunden.']], 404)
                    : new JsonResponse(['update' => $update], $apiPath === '/api/updates/install' ? 202 : 200, ['Cache-Control' => 'no-store']);
            } catch (\Throwable $error) {
                return new JsonResponse(['error' => ['code' => 'UPDATE_FAILED', 'message' => $error->getMessage()]], 422);
            }
        }
        if ((str_starts_with($apiPath, '/api/integrations/') || str_starts_with($apiPath, '/api/api-users') || str_starts_with($apiPath, '/api/v1'))
            && !$this->permissions->isGranted(PermissionService::MANAGE_SETTINGS, $backendUser)) {
            return new JsonResponse(['error' => ['code' => 'FORBIDDEN', 'message' => 'Schnittstellen dürfen nur von TYPO3-Administratoren verwaltet werden.']], 403);
        }
        $api = $this->apiFactory->create($identity,$apiPath==='/api/dashboard/summary'&&$request->getMethod()==='GET'||$apiPath==='/api/settings/dashboard-quick-actions');
        $query = $request->getQueryParams();
        unset($query['path']);
        if ($apiPath === '/api/settings/dashboard-quick-actions' || $apiPath === '/api/settings/menus' || $apiPath === '/api/menus' || str_starts_with($apiPath,'/api/menus/')) $query = [];
        [$status, $payload] = $api->handle(
            $request->getMethod(),
            $apiPath,
            array_merge($query, is_array($body) ? $body : []),
            (string)($request->getHeaderLine('X-Player-Key'))
        );
        return new JsonResponse($payload, $status, ['Cache-Control' => 'no-store']);
    }
}
