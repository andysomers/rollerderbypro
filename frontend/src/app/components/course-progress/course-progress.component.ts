import {Component, Input, ChangeDetectionStrategy} from "@angular/core";
import {CourseProgress} from "../../models/courses/domain/course-progress";

@Component({
  selector: 'app-course-progress',
  templateUrl: './course-progress.component.html',
  styleUrls: ['./course-progress.component.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class CourseProgressComponent {

  @Input()
  progress: CourseProgress = {
    isCourseActive: false,
    isEnrolled: false,
    isPassed: false,
    canEnroll: false,
    skillsTotal: 0,
    skillsPassed: 0
  };
}
