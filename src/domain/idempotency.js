export function stableJson(value) {
    if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
    if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
    return JSON.stringify(value);
}

export function isCreationRequest(method, path) {
    if (method !== 'POST') return false;
    return /^\/(properties|tenants|documents|issues|costs|contacts|buildings|exposes|utility-statements|rentals)$/.test(path)
        || /^\/rentals\/[^/]+\/(applications|viewings|complete)$/.test(path)
        || path === '/rentals/leases/confirm'
        || /^\/utility-statements\/[^/]+\/copy$/.test(path);
}
