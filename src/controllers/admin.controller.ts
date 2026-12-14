import { NextFunction, Request, Response } from 'express';
import {
  listAllBusinesses,
  onboardBusiness,
  updateBusinessStatus,
  updateBusinessStatusSchema,
} from '../services/admin.service';
import { registerSchema } from '../services/auth.service';
import { getDbPool, parseUuidParam } from '../utils/validation';

export async function listBusinesses(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await listAllBusinesses(getDbPool(req));
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
}

export async function createBusiness(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = registerSchema.parse(req.body);
    const created = await onboardBusiness(input, getDbPool(req));
    res.status(201).json(created);
  } catch (error) {
    next(error);
  }
}

export async function patchBusinessStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const businessId = parseUuidParam(req.params.id, 'business id');
    const input = updateBusinessStatusSchema.parse(req.body);
    const updated = await updateBusinessStatus(businessId, input.isActive, getDbPool(req));
    res.status(200).json({ business: updated });
  } catch (error) {
    next(error);
  }
}
