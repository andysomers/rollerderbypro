import {TestBed} from '@angular/core/testing';
import {ActivatedRoute, convertToParamMap, Router} from '@angular/router';
import {of, throwError} from 'rxjs';
import {PlanningOfficialComponent} from './planning-official.component';
import {PlanningService} from '../../services/planning.service';
import {NotificationService} from '../../services/notification.service';
import {DialogService} from '../../services/dialog.service';
import {SessionService} from '../../services/session.service';
import {PageService} from '../../services/page.service';
import {PageState} from '../../models/page.state';

const official = {id: 4, derbyName: 'Quagga', pronouns: 'He/him', leagueName: 'ARD', cvUrl: 'https://tinyurl.com/q', notes: ''};
const input = (value: string) => ({target: {value}}) as unknown as Event;

describe('PlanningOfficialComponent', () => {
  let service: any, notificationService: any, router: any;

  function configure(officialId?: number) {
    service = {
      getOfficial: vi.fn().mockReturnValue(of(official)),
      createOfficial: vi.fn().mockReturnValue(of({...official, id: 77})),
      updateOfficial: vi.fn().mockReturnValue(of(official)),
      deleteOfficial: vi.fn().mockReturnValue(of(undefined))
    };
    notificationService = {show: vi.fn()};
    router = {navigate: vi.fn()};
    let pageState = PageState.create({} as Router);
    const params = convertToParamMap(officialId === undefined ? {} : {officialId: String(officialId)});
    TestBed.configureTestingModule({
      providers: [
        PlanningOfficialComponent,
        {provide: PlanningService, useValue: service},
        {provide: NotificationService, useValue: notificationService},
        {provide: DialogService, useValue: {show: vi.fn()}},
        {provide: SessionService, useValue: {hasScope: () => of(true)}},
        {provide: PageService, useValue: {invoke: (fn: (p: PageState) => PageState) => (pageState = fn(pageState))}},
        {provide: ActivatedRoute, useValue: {paramMap: of(params), snapshot: {paramMap: params}}},
        {provide: Router, useValue: router}
      ]
    });
    const comp = TestBed.inject(PlanningOfficialComponent);
    comp.ngOnInit();
    return comp;
  }

  it('creates an official from a derby name and opens it', () => {
    const comp = configure();
    expect(comp.canSave).toBe(false);
    comp.set('derbyName', input('  Denial '));
    comp.save();
    expect(service.createOfficial.mock.calls[0][0]).toMatchObject({derbyName: 'Denial'});
    expect(router.navigate).toHaveBeenCalledWith(['/planning/officials', 77]);
  });

  it('shows an existing official and the server message when the derby name is taken', () => {
    const comp = configure(4);
    expect(comp.fields.cvUrl).toBe('https://tinyurl.com/q');
    service.updateOfficial.mockReturnValue(throwError(() => ({error: {derbyName: ['An official with this derby name already exists']}})));
    comp.save();
    expect(comp.error('derbyName')).toContain('already exists');
    expect(notificationService.show).toHaveBeenCalled();
  });
});
