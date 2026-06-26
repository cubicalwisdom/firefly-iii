<?php

declare(strict_types=1);

namespace FireflyIII\Api\V1\Controllers\Models\ObjectGroup;

use FireflyIII\Api\V1\Controllers\Controller;
use FireflyIII\Api\V1\Requests\Models\ObjectGroup\StoreRequest;
use FireflyIII\Models\ObjectGroup;
use FireflyIII\Transformers\ObjectGroupTransformer;
use FireflyIII\User;
use Illuminate\Http\JsonResponse;
use League\Fractal\Resource\Item;

final class StoreController extends Controller
{
    public function store(StoreRequest $request): JsonResponse
    {
        /** @var User $user */
        $user        = auth()->user();
        $data        = $request->getStoreData();

        $objectGroup = ObjectGroup::create([
            'user_id'       => $user->id,
            'user_group_id' => $user->user_group_id,
            'title'         => $data['title'],
            'order'         => (int) ($data['order'] ?? 0),
        ]);

        $manager     = $this->getManager();

        /** @var ObjectGroupTransformer $transformer */
        $transformer = app(ObjectGroupTransformer::class);
        $transformer->setParameters($this->parameters);

        $resource    = new Item($objectGroup, $transformer, 'object_groups');

        return response()->json($manager->createData($resource)->toArray())->header('Content-Type', self::CONTENT_TYPE);
    }
}
