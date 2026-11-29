import express from 'express';
import db from './db.js';
import { changeEntity, readEntities } from './entityOperations.js';
import { COST_RECURRENCES } from '../src/domain/costs.js';
import { creationIntent, withLocalCreationReceipt } from './creationReceipts.js';

export const createCrudRouter = entityName => {
    const router = express.Router();
    const requireJsonObject = (req, res, next) => {
        if (!req.is('application/json')) return res.status(415).json({ error: 'Content-Type must be application/json' });
        if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) return res.status(400).json({ error: 'Request body must be a JSON object' });
        if (entityName === 'costs' && Object.hasOwn(req.body, 'recurrence') && !COST_RECURRENCES.includes(req.body.recurrence)) return res.status(400).json({ error: 'recurrence: invalid selection.' });
        next();
    };
    router.get('/', (_req, res) => res.json(readEntities(db.data, entityName)));
    router.get('/:id', (req, res) => {
        const item = readEntities(db.data, entityName).find(item => item.id === req.params.id);
        return item ? res.json(item) : res.status(404).json({ error: 'Not found' });
    });
    async function mutate(req, res) {
        const intent = creationIntent(req.method, `/${entityName}`, req.get('Idempotency-Key'), req.body);
        let result;
        await db.update(data => {
            const draft = structuredClone(data);
            result = withLocalCreationReceipt(draft, intent, () => changeEntity(draft, entityName, req.method, req.params.id || req.body?.id, req.body));
            Object.assign(data, draft);
        });
        res.status(req.method === 'POST' ? 201 : 200).json(result);
    }
    router.post('/', requireJsonObject, mutate);
    router.put('/:id', requireJsonObject, mutate);
    router.delete('/:id', mutate);
    router.use((error, _req, res, _next) => res.status(error.status || 500).json({ error: error.message }));
    return router;
};
