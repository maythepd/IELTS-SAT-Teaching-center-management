import type { Request, Response } from 'express';
import { Validator } from '../utils/errors.ts';
import { FileAssetModel, fileAssetModel } from '../models/FileAssetModel.ts';

export class FileController {
  private readonly fileModel: FileAssetModel;

  constructor(files: FileAssetModel = fileAssetModel) {
    this.fileModel = files;
  }

  public uploadFile = async (req: Request) => {
    return this.fileModel.upload(req.user as any, req.file);
  };

  public downloadFile = async (req: Request, res: Response) => {
    const f = await this.fileModel.download(req.user as any, Validator.integer(req.params.id));
    res.type(f.mime_type);
    res.setHeader(
      'Content-Disposition',
      `${f.mime_type.startsWith('audio/') || f.mime_type === 'video/webm' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.original_name)}`
    );
    res.send(f.buffer);
  };
}

export const fileController = new FileController(fileAssetModel);
