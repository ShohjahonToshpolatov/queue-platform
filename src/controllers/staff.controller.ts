import { NextFunction, Request, Response } from 'express';
import {
  assignStaffServices,
  assignStaffServicesSchema,
  createStaff,
  createStaffSchema,
  deleteStaff,
  getStaffById,
  listStaff,
  updateStaff,
  updateStaffSchema,
} from '../services/staff.service';
import { getAuthContext, getDbPool, parseUuidParam } from '../utils/validation';

export async function list(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const staff = await listStaff(businessId, getDbPool(req));
    res.status(200).json({ staff });
  } catch (error) {
    next(error);
  }
}

export async function getById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const staffId = parseUuidParam(req.params.id, 'staff id');
    const staffMember = await getStaffById(businessId, staffId, getDbPool(req));
    res.status(200).json({ staff: staffMember });
  } catch (error) {
    next(error);
  }
}

export async function create(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const input = createStaffSchema.parse(req.body);
    const staffMember = await createStaff(businessId, input, getDbPool(req));
    res.status(201).json({ staff: staffMember });
  } catch (error) {
    next(error);
  }
}

export async function update(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const staffId = parseUuidParam(req.params.id, 'staff id');
    const input = updateStaffSchema.parse(req.body);
    const staffMember = await updateStaff(businessId, staffId, input, getDbPool(req));
    res.status(200).json({ staff: staffMember });
  } catch (error) {
    next(error);
  }
}

export async function setServices(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const staffId = parseUuidParam(req.params.id, 'staff id');
    const input = assignStaffServicesSchema.parse(req.body);
    const staffMember = await assignStaffServices(
      businessId,
      staffId,
      input.serviceIds,
      getDbPool(req)
    );
    res.status(200).json({ staff: staffMember });
  } catch (error) {
    next(error);
  }
}

export async function remove(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { businessId } = getAuthContext(req);
    const staffId = parseUuidParam(req.params.id, 'staff id');
    await deleteStaff(businessId, staffId, getDbPool(req));
    res.status(204).send();
  } catch (error) {
    next(error);
  }
}
