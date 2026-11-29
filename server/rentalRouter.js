import express from 'express';
import { overview, updateRental, saveApplication, saveViewing, updateLease } from './rentalService.js';
import db from './db.js';
import { createRentalService } from './rentalOperations.js';
import { creationIntent } from './creationReceipts.js';

export const rentalRouter = express.Router();
rentalRouter.use((req, res, next) => {
    if (['POST', 'PUT'].includes(req.method)) {
        if (!req.is('application/json')) return res.status(415).json({ error: 'Content-Type must be application/json' });
        if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) return res.status(400).json({ error: 'JSON object required' });
        const intent = creationIntent(req.method, `/rentals${req.path === '/' ? '' : req.path}`, req.get('Idempotency-Key'), req.body);
        req.rentals = createRentalService(db, intent);
    }
    next();
});
rentalRouter.get('/', (_req, res) => res.json(overview()));
rentalRouter.post('/', async (req, res) => res.status(201).json(await req.rentals.createRental(req.body)));
rentalRouter.put('/:id', async (req, res) => res.json(await updateRental(req.params.id, req.body)));
rentalRouter.post('/:id/applications', async (req, res) => res.status(201).json(await req.rentals.saveApplication(req.params.id, null, req.body)));
rentalRouter.put('/:id/applications/:applicationId', async (req, res) => res.json(await saveApplication(req.params.id, req.params.applicationId, req.body)));
rentalRouter.post('/:id/viewings', async (req, res) => res.status(201).json(await req.rentals.saveViewing(req.params.id, null, req.body)));
rentalRouter.put('/:id/viewings/:viewingId', async (req, res) => res.json(await saveViewing(req.params.id, req.params.viewingId, req.body)));
rentalRouter.post('/:id/complete', async (req, res) => res.json(await req.rentals.completeRental(req.params.id, req.body)));
rentalRouter.post('/leases/confirm', async (req, res) => res.status(201).json(await req.rentals.confirmLegacyLease(req.body)));
rentalRouter.put('/leases/:id', async (req, res) => res.json(await updateLease(req.params.id, req.body, true)));
rentalRouter.put('/leases/:id/end', async (req, res) => res.json(await updateLease(req.params.id, req.body)));
rentalRouter.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Vermietung konnte nicht gespeichert werden.' });
});
