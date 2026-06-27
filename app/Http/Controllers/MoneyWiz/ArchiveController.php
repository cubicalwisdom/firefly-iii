<?php

declare(strict_types=1);

namespace FireflyIII\Http\Controllers\MoneyWiz;

use FireflyIII\Http\Controllers\Controller;
use FireflyIII\Support\MoneyWizArchive\MoneyWizArchiveRepository;
use FireflyIII\Support\MoneyWizArchive\MoneyWizLayoutPreferences;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

final class ArchiveController extends Controller
{
    public function __construct(
        private readonly MoneyWizArchiveRepository $repository,
        private readonly MoneyWizLayoutPreferences $preferences,
    ) {}

    public function accounts(): JsonResponse
    {
        try {
            return response()->json($this->repository->accountsPayload($this->preferences->read()));
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage(), 'data' => [], 'object_groups' => []], 404);
        }
    }

    public function transactions(Request $request): JsonResponse
    {
        try {
            return response()->json($this->repository->transactionsPayload($request->query()));
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage(), 'data' => []], 404);
        }
    }

    public function layoutPreferences(): JsonResponse
    {
        return response()->json(['data' => $this->preferences->read()]);
    }

    public function saveLayoutPreferences(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->preferences->write($request->all())]);
    }
}
