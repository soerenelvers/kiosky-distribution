<?php

declare(strict_types=1);

namespace Kiosky\Kiosky\Middleware;

use Kiosky\Core\ApiAccess;
use Kiosky\Core\ExternalRequest;
use Kiosky\Core\PlayerLauncher;
use Kiosky\Kiosky\Service\ApiFactory;
use Kiosky\Kiosky\Service\AppRenderer;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;
use TYPO3\CMS\Core\Http\HtmlResponse;
use TYPO3\CMS\Core\Http\JsonResponse;
use TYPO3\CMS\Core\Http\Response;
use TYPO3\CMS\Core\Utility\GeneralUtility;

final readonly class PlayerMiddleware implements MiddlewareInterface
{
    public function __construct(
        private ApiFactory $apiFactory,
        private AppRenderer $renderer,
    ) {
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $sitePath = $request->getAttribute('normalizedParams')?->getSitePath() ?? '/';
        $uriPath = $request->getUri()->getPath();
        if ($sitePath !== '/' && str_starts_with($uriPath,$sitePath)) $uriPath = substr($uriPath,strlen($sitePath));
        $path = '/' . trim($uriPath, '/') . '/';
        $base = $request->getUri()->getScheme() . '://' . $request->getUri()->getAuthority() . rtrim($sitePath,'/');
        if($path==='/kiosky-player-offline/'){if(!in_array($request->getMethod(),['GET','HEAD'],true))return new Response('php://temp',405);$response=new Response('php://temp',200,['Content-Type'=>'application/javascript','Cache-Control'=>'no-cache','Service-Worker-Allowed'=>$sitePath,'X-Content-Type-Options'=>'nosniff']);if($request->getMethod()==='GET')$response->getBody()->write((string)file_get_contents((string)GeneralUtility::getFileAbsFileName('EXT:kiosky/Resources/Public/App/player/offline-worker.js')));return $response;}
        if($path==='/kiosky-player-update/') {
            if(!in_array(strtoupper($request->getMethod()),['GET','HEAD'],true))return new Response('php://temp',405,['Allow'=>'GET, HEAD']);
            $query=$request->getQueryParams();
            [, $rollout]=$this->apiFactory->create(['id'=>'public','name'=>'','email'=>'','role'=>'viewer'],true)->handle('GET','/api/player-rollout');
            if(!PlayerLauncher::rolloutAllowed((int)$rollout['percentage'],$query['cohort']??null))return new Response('php://temp',204,['Cache-Control'=>'no-store']);
            try{$update=PlayerLauncher::update(is_string($query['platform']??null)?$query['platform']:'',($query['file']??'')==='1',(string)GeneralUtility::getFileAbsFileName('EXT:kiosky/Resources/Public/App/launchers/'));}
            catch(\RuntimeException $error){return new JsonResponse(['error'=>['message'=>$error->getMessage()]],$error->getCode()?:503,['Cache-Control'=>'no-store']);}
            $response=new Response('php://temp',200,['Content-Type'=>$update['contentType'],'Content-Length'=>(string)strlen($update['body']),'Cache-Control'=>'no-store','X-Content-Type-Options'=>'nosniff']);
            if(strtoupper($request->getMethod())==='GET')$response->getBody()->write($update['body']);return $response;
        }
        if (preg_match('#^/kiosky-player-download/([^/]+)/$#', $path, $match)) {
            if (!in_array(strtoupper($request->getMethod()), ['GET','HEAD'], true)) return new Response('php://temp',405,['Allow'=>'GET, HEAD']);
            try {
                $download = PlayerLauncher::download(rawurldecode($match[1]), $base.'/kiosky-player-browser/', (string)GeneralUtility::getFileAbsFileName('EXT:kiosky/Resources/Public/App/launchers/'),['apiEndpoint'=>$base.'/kiosky-api/','playerBaseUrl'=>$base.'/kiosky-player/']);
            } catch (\RuntimeException $error) { return new JsonResponse(['error'=>['message'=>$error->getMessage()]],$error->getCode() ?: 503,['Cache-Control'=>'no-store']); }
            $response = new Response('php://temp',200,['Content-Type'=>$download['contentType'],'Content-Disposition'=>'attachment; filename="'.$download['filename'].'"','Content-Length'=>(string)strlen($download['body']),'Cache-Control'=>'no-store','X-Content-Type-Options'=>'nosniff']);
            if (strtoupper($request->getMethod()) === 'GET') $response->getBody()->write($download['body']);
            return $response;
        }
        if ($path === '/speisekarten/') {
            if (is_string($request->getQueryParams()['freigabe'] ?? null) && $request->getQueryParams()['freigabe']!=='') return new HtmlResponse($this->renderer->renderMenus($base.'/kiosky-api/',$request),200,['Cache-Control'=>'no-store','Referrer-Policy'=>'no-referrer']);
            $uriBuilder = \TYPO3\CMS\Core\Utility\GeneralUtility::makeInstance(\TYPO3\CMS\Backend\Routing\UriBuilder::class);
            return new \TYPO3\CMS\Core\Http\RedirectResponse((string)$uriBuilder->buildUriFromRoute('web_kiosky',['menus'=>'1']),303,['Cache-Control'=>'no-store']);
        }
        if ($path === '/kiosky-player/') {
            $html=$this->renderer->render('typo3', $base . '/kiosky-api/', $base . '/kiosky-player/', $request);$headers=['Cache-Control'=>'no-store','Referrer-Policy'=>'no-referrer'];
            if(($request->getQueryParams()['tizen']??'')==='1'){try{$html=\Kiosky\Core\TizenPlayer::document($html,$base.'/kiosky-assets/',$request->getQueryParams()['display']??null,$request->getQueryParams()['key']??null);}catch(\RuntimeException $e){return new JsonResponse(['error'=>['message'=>$e->getMessage()]],400);}$headers['Content-Security-Policy']="default-src 'self' https: data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'";}
            return new HtmlResponse($html,200,$headers);
        }
        if ($path === '/kiosky-player-center/' || $path === '/player/') {
            return new HtmlResponse($this->renderer->renderPlayerPortal('index', $base . '/kiosky-api/', $base . '/kiosky-player/', $base . '/kiosky-player-browser/', $request), 200, ['Cache-Control' => 'no-store', 'Referrer-Policy'=>'no-referrer']);
        }
        if ($path === '/kiosky-player-browser/') {
            return new HtmlResponse($this->renderer->renderPlayerPortal('browser', $base . '/kiosky-api/', $base . '/kiosky-player/', $base . '/kiosky-player-browser/', $request), 200, ['Cache-Control' => 'no-store', 'Referrer-Policy'=>'no-referrer']);
        }
        $directExternal = preg_match('#^/kiosky-api/v1(?:/|$)#', $path) === 1;
        if ($path !== '/kiosky-api/' && !$directExternal) return $handler->handle($request);
        $apiPath = $directExternal ? '/api/v1' . rtrim(substr($path,strlen('/kiosky-api/v1')),'/') : (string)($request->getQueryParams()['path'] ?? '');
        if(preg_match('#^/api/customer-portal(?:/(uploads|proposals|files)(?:/[^/]+)?)?$#',$apiPath)){
            $limit=$apiPath==='/api/customer-portal/uploads'?28000000:50000;$stream=$request->getBody();$declared=$request->getHeaderLine('Content-Length');
            if(is_numeric($declared)&&(float)$declared>$limit||($stream->getSize()??0)>$limit)return new JsonResponse(['error'=>['message'=>'Anfrage zu groß.']],413);
            if($stream->isSeekable())$stream->rewind();$raw='';
            try{while(!$stream->eof()){$chunk=$stream->read(65536);if($chunk==='')break;if(strlen($raw)+strlen($chunk)>$limit)throw new \RuntimeException('Anfrage zu groß.',413);\Kiosky\Core\CustomerVault::assertRequest(strlen($raw)+strlen($chunk));$raw.=$chunk;}}catch(\RuntimeException $e){return new JsonResponse(['error'=>['message'=>$e->getMessage()]],$e->getCode()?:413);}
            $customerToken=$request->getHeaderLine('X-Customer-Token');if(!preg_match('/^[a-f0-9]{64}$/D',$customerToken))return new JsonResponse(['error'=>['message'=>'Der Kundenlink ist ungültig.']],401);
            try{\Kiosky\Core\CustomerVault::assertRequest(strlen($raw));}catch(\RuntimeException $e){return new JsonResponse(['error'=>['message'=>$e->getMessage()]],$e->getCode());}
            if(in_array($request->getMethod(),['POST','PUT'],true)){$check=$this->apiFactory->create(['id'=>'customer','name'=>'Kundenportal','email'=>'','role'=>'viewer','ipAddress'=>(string)($request->getServerParams()['REMOTE_ADDR']??'')],true);[$status,$payload]=$check->handle('GET','/api/customer-portal',[],$customerToken);if($status>=400)return new JsonResponse($payload,$status,['Cache-Control'=>'no-store']);}
            try{$body=$raw===''?[]:json_decode($raw,true,32,JSON_THROW_ON_ERROR);if(!is_array($body)||($raw!==''&&!str_starts_with(ltrim($raw),'{')))throw new \RuntimeException();}catch(\Throwable){return new JsonResponse(['error'=>['message'=>'Ungültiges JSON.']],400);}
            $api=$this->apiFactory->create(['id'=>'customer','name'=>'Kundenportal','email'=>'','role'=>'viewer','ipAddress'=>(string)($request->getServerParams()['REMOTE_ADDR']??'')],true);
            [$status,$payload]=$api->handle($request->getMethod(),$apiPath,$body,$request->getHeaderLine('X-Customer-Token'));return new JsonResponse($payload,$status,['Cache-Control'=>'no-store','Referrer-Policy'=>'no-referrer','X-Content-Type-Options'=>'nosniff']);
        }
        if (preg_match('#^/api/menu-share/(session|menus(?:/[^/]+)?)$#',$apiPath)) {
            $raw=(string)$request->getBody();
            if (strlen($raw)>3000000) return new JsonResponse(['error'=>['message'=>'Anfrage zu groß.']],413);
            $body=json_decode($raw,true);
            if ($raw!=='' && !is_array($body)) return new JsonResponse(['error'=>['message'=>'Ungültiges JSON.']],400);
            $header=$request->getHeaderLine('Authorization');$token=str_starts_with($header,'Bearer ')?substr($header,7):'';
            $api=$this->apiFactory->create(['id'=>'menu-share','name'=>'Speisekarten-Freigabe','email'=>'','role'=>'viewer','ipAddress'=>(string)($request->getServerParams()['REMOTE_ADDR'] ?? '')],true);
            [$status,$payload]=$api->handle($request->getMethod(),$apiPath,$body ?? [],$token);
            return new JsonResponse($payload,$status,['Cache-Control'=>'no-store','Referrer-Policy'=>'no-referrer']);
        }
        if(preg_match('#^/api/public/tickets/[^/]{1,300}$#',$apiPath)&&strtoupper($request->getMethod())==='GET'){
            $api=$this->apiFactory->create(['id'=>'public-tickets','name'=>'Ticketanbieter','email'=>'','role'=>'viewer'],true);
            [$status,$payload]=$api->handle('GET',$apiPath);
            return new JsonResponse($payload,$status,['Cache-Control'=>'no-store','Referrer-Policy'=>'no-referrer','X-Content-Type-Options'=>'nosniff']);
        }
        $isPlayer = preg_match('#^/api/player/[^/]+/(state|heartbeat|proof|commands|capture)$#', $apiPath) === 1 || str_starts_with($apiPath, '/api/player-pairings');
        $pairingCors=preg_match('#^/api/player-pairings(?:/[^/]+)?$#',$apiPath)?\Kiosky\Core\TizenPlayer::pairingHeaders():[];
        if($pairingCors&&strtoupper($request->getMethod())==='OPTIONS')return new Response('php://temp',204,$pairingCors);
        $isExternal = $apiPath === '/api/v1' || str_starts_with($apiPath, '/api/v1/');
        if (!$isPlayer && !$isExternal) {
            return new JsonResponse(['error' => ['code' => 'FORBIDDEN', 'message' => 'Öffentlich ist nur die Player-API verfügbar.']], 403);
        }
        if ($isExternal) {
            $requestId = bin2hex(random_bytes(16));
            try {
                $body = ExternalRequest::body((string)$request->getBody());
                $query = $request->getQueryParams();
                unset($query['path']);
                $token = ApiAccess::token($request->getHeaderLine('Authorization'),$request->getHeaderLine('X-API-Key'));
                $api = $this->apiFactory->create(['id'=>'external','name'=>'Externe API','email'=>'','role'=>'viewer'],true);
                $legacyKey = trim((string)($GLOBALS['TYPO3_CONF_VARS']['EXTENSIONS']['kiosky']['externalApiKey'] ?? ''));
                [$status,$payload] = $api->handleExternal($request->getMethod(),$apiPath,array_merge($query,$body),$token,$legacyKey,$requestId,(string)($request->getServerParams()['REMOTE_ADDR'] ?? ''));
                if ($apiPath === '/api/v1' && $status === 200) {
                    $payload['documentation'] = $base.'/kiosky-assets/docs/external-api.md';
                    $payload['openapi'] = $base.'/kiosky-assets/docs/openapi.yaml';
                }
            } catch (\RuntimeException $error) {
                $status = $error->getCode() ?: 400;
                $payload = ExternalRequest::error($error);
            }
            return new JsonResponse($payload,$status,ExternalRequest::headers($requestId,$status));
        }
        try{$body=\Kiosky\Core\PlayerRequest::decode((string)$request->getBody(),$apiPath);}catch(\RuntimeException $e){return new JsonResponse(['error'=>['code'=>'INVALID_PLAYER_REQUEST','message'=>$e->getMessage()]],$e->getCode(),$pairingCors);}
        $query = $request->getQueryParams();
        unset($query['path']);
        $api = $this->apiFactory->create(['id' => 'player', 'name' => 'Player', 'email' => '', 'role' => 'viewer'],preg_match('#^/api/player/[^/]+/(state|commands|heartbeat|proof|capture)$#',$apiPath)===1);
        [$status, $payload] = $api->handle($request->getMethod(), $apiPath, array_merge($query, is_array($body) ? $body : []), $request->getHeaderLine('X-Player-Key'));
        return new JsonResponse($payload, $status, ['Cache-Control' => 'no-store', 'Referrer-Policy'=>'no-referrer']+$pairingCors);
    }
}
