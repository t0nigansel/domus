import { api } from '../../utils/api';

export const rentalService = {
    async request(endpoint = '', data, method = 'POST') {
        const path = `/rentals${endpoint}`;
        return data === undefined ? api.get(path) : api[method.toLowerCase()](path, data);
    },
};
