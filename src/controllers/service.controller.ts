import { NextFunction, Request, Response } from 'express';
import {
  createService,
  createServiceSchema,
  deleteService,
  getServiceById,
  listServices,
  updateService,
  updateServiceSchema,
} from '../services/service.service';
import { getAuthContext, getDbPool, parseUuidParam } from '../utils/validation';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const services = await listServices(businessId, getDbPool(req));
    res.status(200).json({ services });
  } catch (error) {
    next(error);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const serviceId = parseUuidParam(req.params.id, 'service id');
    const service = await getServiceById(businessId, serviceId, getDbPool(req));
    res.status(200).json({ service });
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const input = createServiceSchema.parse(req.body);
    const service = await createService(businessId, input, getDbPool(req));
    res.status(201).json({ service });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const serviceId = parseUuidParam(req.params.id, 'service id');
    const input = updateServiceSchema.parse(req.body);
    const service = await updateService(businessId, serviceId, input, getDbPool(req));
    res.status(200).json({ service });
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const serviceId = parseUuidParam(req.params.id, 'service id');
    await deleteService(businessId, serviceId, getDbPool(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
