import { PageState, PageButton } from './page.state';
import { ScreenSize } from './screen-size';
import { Scope } from './scope';
import { Tab } from './tab';
import { Tabs } from './tabs';
import { UserSession } from './user-session';

function session(scopes: string[]): UserSession {
  return {
    userId: 1,
    displayName: 'Jane',
    administrator: false,
    skater: true,
    contactSafe: false,
    trainer: false,
    bench: false,
    scopes,
    tenantIds: [1],
    currentTenantId: 1,
    derbyNumbers: {},
  };
}

function button(text: string, overrides: Partial<PageButton> = {}): PageButton {
  return {text, icon: 'x', visible: true, enabled: true, primary: false, active: false, ...overrides};
}

describe('PageState', () => {
  let router: { navigate: ReturnType<typeof vi.fn> };
  let page: PageState;

  const loggedIn = (scopes: string[] = []) => page.withUserSession(session(scopes));
  const menu = (state: PageState, text: string) => state.data.menuButtons.find(b => b.text === text)!;

  beforeEach(() => {
    router = {navigate: vi.fn()};
    page = PageState.create(router as any);
  });

  describe('menu access by scope', () => {
    it('enables no menu entry without a session', () => {
      expect(page.data.menuButtons.every(b => !b.enabled)).toBe(true);
      expect(page.isLoggedIn).toBe(false);
    });

    it('enables only the entries whose scope the session has', () => {
      const state = loggedIn([Scope.HOME_READ, Scope.GAMES_READ]);
      expect(state.data.menuButtons.filter(b => b.enabled).map(b => b.text)).toEqual(['Home', 'Games']);
    });

    it('enables Administration with the users-write scope', () => {
      expect(menu(loggedIn([Scope.USERS_WRITE]), 'Administration').enabled).toBe(true);
    });

    it('enables Administration with only the tenant-write scope', () => {
      expect(menu(loggedIn([Scope.TENANT_WRITE]), 'Administration').enabled).toBe(true);
    });

    it('keeps Administration disabled for read-only admin scopes', () => {
      expect(menu(loggedIn([Scope.USERS_READ, Scope.TENANT_READ]), 'Administration').enabled).toBe(false);
    });

    it('disables everything again when the session ends', () => {
      const state = loggedIn([Scope.HOME_READ]).withUserSession(undefined);
      expect(state.data.menuButtons.every(b => !b.enabled)).toBe(true);
    });

    it('navigates to the right path when a menu entry is clicked', () => {
      const clicks: Record<string, string> = {
        'Home': '/home', 'Courses': '/courses', 'Study Corner': '/tests', 'Games': '/games', 'Administration': '/admin',
      };
      for (const [text, path] of Object.entries(clicks)) {
        router.navigate.mockClear();
        menu(page, text).onClick!();
        expect(router.navigate).toHaveBeenCalledWith([path]);
      }
    });

    it('answers hasScope from the session', () => {
      const state = loggedIn([Scope.HOME_READ]);
      expect(state.hasScope(Scope.HOME_READ)).toBe(true);
      expect(state.hasScope(Scope.GAMES_READ)).toBe(false);
      expect(page.hasScope(Scope.HOME_READ)).toBe(false);
    });
  });

  describe('actions', () => {
    const actions = () => [
      button('Save', {primary: true}),
      button('Delete'),
      button('Export'),
    ];

    it('splits actions into primary and more', () => {
      const state = page.withActions(actions());
      expect(state.data.primaryActions.map(a => a.text)).toEqual(['Save']);
      expect(state.data.moreActions.map(a => a.text)).toEqual(['Delete', 'Export']);
      expect(state.data.allActions.length).toBe(3);
    });

    it('only reports actions while logged in and when one is visible', () => {
      const withActions = page.withActions(actions());
      expect(withActions.hasPrimaryActions()).toBe(false);
      expect(withActions.hasMoreActions()).toBe(false);
      const user = withActions.withUserSession(session([]));
      expect(user.hasPrimaryActions()).toBe(true);
      expect(user.hasMoreActions()).toBe(true);
      const hidden = user.withActions([button('Save', {primary: true, visible: false}), button('Delete', {visible: false})]);
      expect(hidden.hasPrimaryActions()).toBe(false);
      expect(hidden.hasMoreActions()).toBe(false);
    });

    it('shows the desktop action bar only on desktop with a visible action', () => {
      const user = loggedIn().withActions(actions());
      expect(user.showActionsDesktop).toBe(true);
      expect(user.withScreenSize(ScreenSize.M_876).showActionsDesktop).toBe(false);
      expect(loggedIn().withActions([button('x', {visible: false})]).showActionsDesktop).toBe(false);
      expect(loggedIn().withActions([]).showActionsDesktop).toBe(false);
    });

    it('shows the mobile action button only for exactly one visible primary action', () => {
      const mobile = loggedIn().withScreenSize(ScreenSize.M_876);
      expect(mobile.withActions([button('Save', {primary: true})]).showActionsMobile).toBe(true);
      expect(mobile.withActions([button('Save', {primary: true}), button('Add', {primary: true})]).showActionsMobile).toBe(false);
      expect(mobile.withActions([button('Save', {primary: true, visible: false})]).showActionsMobile).toBe(false);
      expect(mobile.withScreenSize(ScreenSize.XXL_MAX).withActions([button('Save', {primary: true})]).showActionsMobile).toBe(false);
    });

    it('shows the mobile menu or more-actions when the menu is open or more actions exist', () => {
      const mobile = loggedIn().withScreenSize(ScreenSize.S_768);
      expect(mobile.showMenuMobileOrMoreActions).toBe(false);
      expect(mobile.withShowMenu(true).showMenuMobileOrMoreActions).toBe(true);
      expect(mobile.withActions([button('Delete')]).showMenuMobileOrMoreActions).toBe(true);
      expect(mobile.withShowMenu(true).showActionsMobileAboveMenu).toBe(true);
      expect(loggedIn().withScreenSize(ScreenSize.L_1200).withShowMenu(true).showActionsMobileAboveMenu).toBe(false);
    });
  });

  describe('screen size', () => {
    it('is desktop only at the widest size', () => {
      expect(page.isDesktop).toBe(true);
      expect(page.isMobile).toBe(false);
      expect(page.withScreenSize(ScreenSize.XL_1400).isDesktop).toBe(false);
      expect(page.withScreenSize(ScreenSize.XL_1400).isMobile).toBe(true);
    });

    it('classifies medium and small mobile sizes', () => {
      expect(page.withScreenSize(ScreenSize.L_1200).isMobileMedium).toBe(false);
      expect(page.withScreenSize(ScreenSize.M_876).isMobileMedium).toBe(true);
      expect(page.withScreenSize(ScreenSize.M_876).isMobileSmall).toBe(false);
      expect(page.withScreenSize(ScreenSize.S_768).isMobileSmall).toBe(true);
    });
  });

  describe('chrome visibility', () => {
    it('shows the top bar only when logged in, on the matching screen size', () => {
      expect(page.showTopBarDesktop).toBe(false);
      expect(loggedIn().showTopBarDesktop).toBe(true);
      expect(loggedIn().showTopBarMobile).toBe(false);
      expect(loggedIn().withScreenSize(ScreenSize.S_768).showTopBarMobile).toBe(true);
      expect(loggedIn().withScreenSize(ScreenSize.S_768).showTopBarDesktop).toBe(false);
    });

    it('hides top bar and tabs when the chrome is hidden', () => {
      const tabs = Tabs.of([Tab.of('A')]);
      const state = loggedIn().withTabs(tabs).withChromeHidden(true);
      expect(state.showTopBarDesktop).toBe(false);
      expect(state.showTabsDesktop).toBe(false);
      expect(loggedIn().withTabs(tabs).showTabsDesktop).toBe(true);
    });

    it('shows tabs on the matching screen size and only when there are tabs', () => {
      const tabs = Tabs.of([Tab.of('A'), Tab.of('B')]);
      expect(page.hasTabs).toBe(false);
      expect(page.showTabsDesktop).toBe(false);
      const state = page.withTabs(tabs);
      expect(state.hasTabs).toBe(true);
      expect(state.showTabsDesktop).toBe(true);
      expect(state.showTabsMobile).toBe(false);
      expect(state.withScreenSize(ScreenSize.M_876).showTabsMobile).toBe(true);
    });

    it('shows the desktop menu only when logged in on desktop', () => {
      expect(page.showMenuDesktop).toBe(false);
      expect(loggedIn().showMenuDesktop).toBe(true);
      expect(loggedIn().withScreenSize(ScreenSize.L_1200).showMenuDesktop).toBe(false);
    });
  });

  describe('center bar', () => {
    it('shows the back button and calls its handler', () => {
      const onClick = vi.fn();
      const state = page.withBackButton(onClick);
      expect(state.showBackButton).toBe(true);
      expect(state.showCenterBar).toBe(true);
      state.data.backButton!.onClick();
      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('removes the back button when given no handler', () => {
      const state = page.withBackButton(vi.fn()).withBackButton(undefined);
      expect(state.showBackButton).toBe(false);
      expect(state.showCenterBar).toBe(false);
    });

    it('shows the center bar for a search handler', () => {
      const search = vi.fn();
      const state = page.withSearch(search);
      expect(state.showCenterBar).toBe(true);
      state.data.search!('abc');
      expect(search).toHaveBeenCalledWith('abc');
      expect(state.withSearch(undefined).showCenterBar).toBe(false);
    });
  });

  describe('toContentHeightStyle', () => {
    it('leaves room for the top bar on desktop', () => {
      expect(page.toContentHeightStyle()).toBe('calc(100% - 48px)');
    });

    it('leaves room for the tab bar as well when there are tabs', () => {
      expect(page.withTabs(Tabs.of([Tab.of('A')])).toContentHeightStyle()).toBe('calc(100% - 60px - 48px)');
    });

    it('uses the full height on mobile and with hidden chrome', () => {
      expect(page.withScreenSize(ScreenSize.S_768).toContentHeightStyle()).toBe('100%');
      expect(page.withChromeHidden(true).toContentHeightStyle()).toBe('100%');
    });
  });

  describe('reset', () => {
    const busy = () => loggedIn([Scope.HOME_READ])
      .withBackButton(vi.fn())
      .withSearch(vi.fn())
      .withTabs(Tabs.of([Tab.of('A')]))
      .withActions([button('Save', {primary: true}), button('Delete')])
      .withShowMenu(true)
      .withContentFill(true)
      .withChromeHidden(true);

    it('clears per-page chrome', () => {
      const state = busy().reset('Users');
      expect(state.data.title).toBe('Users');
      expect(state.data.backButton).toBeUndefined();
      expect(state.data.search).toBeUndefined();
      expect(state.hasTabs).toBe(false);
      expect(state.data.allActions).toEqual([]);
      expect(state.data.primaryActions).toEqual([]);
      expect(state.data.moreActions).toEqual([]);
      expect(state.data.showMenu).toBe(false);
      expect(state.data.contentFill).toBe(false);
      expect(state.data.chromeHidden).toBe(false);
    });

    it('keeps the session, screen size and menu access', () => {
      const state = busy().withScreenSize(ScreenSize.M_876).reset();
      expect(state.isLoggedIn).toBe(true);
      expect(state.data.screenSize).toBe(ScreenSize.M_876);
      expect(menu(state, 'Home').enabled).toBe(true);
    });

    it('keeps the old title when no new title is given', () => {
      const state = page.reset('First').reset();
      expect(state.data.title).toBe('First');
    });

    it('does not change the previous state', () => {
      const before = busy();
      before.reset('x');
      expect(before.data.chromeHidden).toBe(true);
      expect(before.data.allActions.length).toBe(2);
    });
  });

  describe('flags', () => {
    it('sets content fill and menu flags', () => {
      expect(page.withContentFill(true).data.contentFill).toBe(true);
      expect(page.withContentWide(true).data.contentWide).toBe(true);
      expect(page.withContentWide(true).reset('x').data.contentWide).toBe(false);
      expect(page.withShowMenu(true).data.showMenu).toBe(true);
    });
  });
});
