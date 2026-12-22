import {League} from '../models/league';
import {SelectInfo} from '../models/select-info';
import {ColorTools} from './color.tools';
import {Team} from '../models/team';
import {Color} from '../models/color';
import {User} from '../models/user';
import {Skater} from '../models/skater';
import {TeamLine} from '../models/team-line';
import {SkillCategory} from '../models/courses/domain/skill-category';
import {TestCategory} from '../models/learning/domain/test-category';
import {TestDifficulty} from '../models/learning/domain/test-difficulty';
import {CourseStatus} from '../models/courses/domain/course-status';
import {TestType} from '../models/learning/domain/test-type';

export class RendererTools {
  public static leagueRenderer(): (value?: League) => SelectInfo {
    return value => {
      if (!value) {
        return SelectInfo.empty();
      }
      return SelectInfo.of([value.displayName]);
    };
  }

  public static teamRenderer(): (value?: Team) => SelectInfo {
    return value => {
      if (!value) {
        return SelectInfo.empty();
      }
      return SelectInfo.of([value.displayName]);
    };
  }

  public static colorRenderer(): (value?: Color) => SelectInfo {
    return value => {
      if (!value) {
        return SelectInfo.empty();
      }
      return SelectInfo.of([value.name]).withColor(ColorTools.readable(value.hex, ColorTools.TEXT_CONTRAST));
    };
  }

  public static userRenderer(): (value?: User) => SelectInfo {
    return value => {
      if (!value) {
        return SelectInfo.empty();
      }
      return SelectInfo.of([value.displayName || value.username]);
    };
  }

  public static skaterRenderer(): (skater: Skater) => SelectInfo {
    return (skater: Skater) => (!skater ? SelectInfo.empty() : SelectInfo.of(['' + skater.derbyNumber, skater.derbyName]));
  }

  public static lineRenderer(): (line: TeamLine) => SelectInfo {
    return (line: TeamLine) => (!line ? SelectInfo.empty() : SelectInfo.of([line.displayName]));
  }

  public static skillScoreRenderer(): (value?: number) => SelectInfo {
    return value => {
      if (value === undefined) {
        return SelectInfo.empty();
      }
      return SelectInfo.of([value.toString()]);
    };
  }

  public static skillCategoryRenderer(): (value?: SkillCategory) => SelectInfo {
    return value => {
      if (!value) {
        return SelectInfo.empty();
      }
      return SelectInfo.of([value.displayName]);
    };
  }

  public static courseStatusRenderer(): (value?: CourseStatus) => SelectInfo {
    return value => (!value ? SelectInfo.empty() : SelectInfo.of([value.displayName]));
  }

  public static testCategoryRenderer(): (value?: TestCategory) => SelectInfo {
    return value => (!value ? SelectInfo.empty() : SelectInfo.of([value.displayName]));
  }

  public static testDifficultyRenderer(): (value?: TestDifficulty) => SelectInfo {
    return value => (!value ? SelectInfo.empty() : SelectInfo.of([value.displayName]));
  }

  public static testTypeRenderer(): (value?: TestType) => SelectInfo {
    return value => (!value ? SelectInfo.empty() : SelectInfo.of([value.displayName]));
  }
}
