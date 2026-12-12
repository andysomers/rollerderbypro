import {GameMapper} from './game-mapper';
import {GameDto} from '../dto/game-dto';

describe('GameMapper', () => {
  const dto: GameDto = {
    id: 3, startDate: '2024-05-04 18:30:00', location: 'Hall', teamId1: 1, teamColor1: 'red',
    teamId2: 2, teamColor2: 'blue', isLive: false, isFinished: true, liveStreamUrl: 'u',
    score1: 100, score2: 90, tenantIds: [1, 2],
  };

  it('fromDto turns the start date into a UTC Date and keeps all other fields', () => {
    const game = GameMapper.fromDto(dto);

    expect(game.startDate).toEqual(new Date(Date.UTC(2024, 4, 4, 18, 30, 0)));
    expect({...game, startDate: undefined}).toEqual({...dto, startDate: undefined});
  });

  it('fromDto keeps a missing start date undefined', () => {
    expect(GameMapper.fromDto({...dto, startDate: undefined}).startDate).toBeUndefined();
  });

  it('toDto sends the start date as an ISO UTC string and keeps other fields', () => {
    const dtoOut = GameMapper.toDto({
      id: 3, location: 'Hall', startDate: new Date(Date.UTC(2024, 4, 4, 18, 30, 0)), score1: 5,
    });

    expect(dtoOut).toEqual({id: 3, location: 'Hall', startDate: '2024-05-04T18:30:00.000Z', score1: 5});
  });

  it('toDto leaves the start date undefined when not set (partial update)', () => {
    expect(GameMapper.toDto({location: 'X'}).startDate).toBeUndefined();
  });
});
