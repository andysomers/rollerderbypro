import {GameDto} from "../dto/game-dto";
import {Game} from "../../game";
import {DateTools} from "../../../tools/date.tools";

export class GameMapper {

  public static fromDto(gameDto: GameDto): Game {
    return {
      ...gameDto,
      startDate: DateTools.fromUtcString(gameDto.startDate)
    };
  }

  public static toDto(game: Partial<Game>): Partial<GameDto> {
    return {
      ...game,
      startDate: DateTools.toUtcString(game.startDate)
    };
  }
}
