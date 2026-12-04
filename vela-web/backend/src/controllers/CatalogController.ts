import type { Request } from 'express';
import { CourseModel, courseModel } from '../models/CourseModel.ts';
import { Validator } from '../utils/errors.ts';

export class CatalogController {
  private readonly courseModel: CourseModel;

  constructor(courses: CourseModel = courseModel) {
    this.courseModel = courses;
  }

  public listPublicCourses = async (req: Request) => {
    return this.courseModel.listPublicCatalog(req.query.keyword);
  };

  public getCourseDetail = async (req: Request) => {
    return this.courseModel.courseDetail(Validator.integer(req.params.id));
  };
}

export const catalogController = new CatalogController(courseModel);
