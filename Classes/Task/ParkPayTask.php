<?php
declare(strict_types=1);
namespace Kiosky\Kiosky\Task;
use Kiosky\Kiosky\Service\ApiFactory;
use Throwable;
use TYPO3\CMS\Core\Utility\GeneralUtility;
use TYPO3\CMS\Scheduler\Task\AbstractTask;
final class ParkPayTask extends AbstractTask
{
    public function execute():bool
    {
        try{GeneralUtility::makeInstance(ApiFactory::class)->create(['id'=>'typo3:parkpay-scheduler','name'=>'ParkPay-Versand','email'=>'','role'=>'admin'],true)->runParkPay();return true;}catch(Throwable){return false;}
    }
}
