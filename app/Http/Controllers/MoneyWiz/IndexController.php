<?php

declare(strict_types=1);

namespace FireflyIII\Http\Controllers\MoneyWiz;

use FireflyIII\Http\Controllers\Controller;
use Illuminate\Contracts\View\Factory;
use Illuminate\Contracts\View\View;

class IndexController extends Controller
{
    public function index(): Factory|View
    {
        app('view')->addLocation(resource_path('views/v2'));
        app('view')->share('title', 'MoneyWiz Mode');
        app('view')->share('subTitle', '');
        app('view')->share('pageTitle', null);
        app('view')->share('mainTitleIcon', 'fa-bolt');

        /** @var AccountDataController $accountData */
        $accountData = app(AccountDataController::class);

        return view('moneywiz.index', ['moneyWizPreload' => ['accounts' => $accountData->accountPayload()]]);
    }
}
