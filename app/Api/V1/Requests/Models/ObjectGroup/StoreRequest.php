<?php

declare(strict_types=1);

namespace FireflyIII\Api\V1\Requests\Models\ObjectGroup;

use FireflyIII\Support\Request\ChecksLogin;
use FireflyIII\Support\Request\ConvertsDataTypes;
use Illuminate\Foundation\Http\FormRequest;

class StoreRequest extends FormRequest
{
    use ChecksLogin;
    use ConvertsDataTypes;

    protected array $acceptedRoles = [];

    public function getStoreData(): array
    {
        return [
            'title' => $this->convertString('title'),
            'order' => $this->convertInteger('order'),
        ];
    }

    public function rules(): array
    {
        return [
            'title' => ['required', 'min:1', 'max:1024', 'uniqueObjectGroup'],
            'order' => ['numeric', 'nullable'],
        ];
    }
}
