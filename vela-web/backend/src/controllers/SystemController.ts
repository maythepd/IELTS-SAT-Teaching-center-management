import type { Request, Response } from 'express';
import { SystemModel, systemModel } from '../models/SystemModel.ts';
import { EnrollmentPaymentModel, enrollmentPaymentModel } from '../models/EnrollmentPaymentModel.ts';

export class SystemController {
  private readonly systemModel: SystemModel;
  private readonly enrollmentPaymentModel: EnrollmentPaymentModel;

  constructor(
    system: SystemModel = systemModel,
    payments: EnrollmentPaymentModel = enrollmentPaymentModel
  ) {
    this.systemModel = system;
    this.enrollmentPaymentModel = payments;
  }

  public health = async () => {
    return this.systemModel.checkHealth();
  };

  public paymentWebhook = async (req: Request, res: Response) => {
    res.json(await this.enrollmentPaymentModel.webhook(req.headers.authorization, req.body));
  };

  public notFound = (_req: Request, res: Response) => {
    res.status(404).json({
      ok: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Không tìm thấy API.'
      }
    });
  };
}

export const systemController = new SystemController(systemModel, enrollmentPaymentModel);
