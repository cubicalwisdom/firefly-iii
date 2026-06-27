<?php

declare(strict_types=1);

namespace FireflyIII\Http\Controllers\MoneyWiz;

use FireflyIII\Http\Controllers\Controller;
use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveRepository;
use FireflyIII\Support\MoneyWizArchive\MoneyWizLayoutPreferences;
use Illuminate\Contracts\View\Factory;
use Illuminate\Contracts\View\View;
use RuntimeException;

class IndexController extends Controller
{
    public function index(MoneyWizArchiveRepository $repository, MoneyWizLayoutPreferences $preferences): Factory|View
    {
        app('view')->addLocation(resource_path('views/v2'));
        app('view')->share('title', 'MoneyWiz Mode');
        app('view')->share('subTitle', '');
        app('view')->share('pageTitle', null);
        app('view')->share('mainTitleIcon', 'fa-bolt');

        try {
            $accounts = $repository->accountsPayload($preferences->read());
        } catch (RuntimeException $exception) {
            $accounts = [
                'data'          => [],
                'object_groups' => [],
                'summary'       => ['net_worth' => '0', 'liabilities' => '0'],
                'message'       => $exception->getMessage(),
            ];
        }

        return view('moneywiz.index', ['moneyWizPreload' => ['accounts' => $accounts]]);
    }
}
