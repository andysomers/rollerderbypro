import {User} from "../../models/user";
import {Tenant} from "../../models/tenant";

export interface UserData {
  userId?: number;
  username: string;
  user?: User;
  displayName: string;
  pronouns: string;
  isAdministrator: boolean;
  isSkater: boolean;
  isContactSafe: boolean;
  isTrainer: boolean;
  isBench: boolean;
  displayNameError?: string;
  isRoleError?: string;
  valid: boolean;
  loading: boolean;
  allTenants: Tenant[];
  selectedTenantIds: number[];
  currentTenantId: number | null;
  defaultTenantId: number | null;
}

export class UserState {
  readonly data: UserData;

  constructor(data: UserData) {
    this.data = data;
  }

  public static create(): UserState {
    return new UserState({
      userId: undefined,
      user: undefined,
      username: '',
      displayName: '',
      pronouns: '',
      isAdministrator: false,
      isSkater: false,
      isContactSafe: false,
      isTrainer: false,
      isBench: false,
      displayNameError: '',
      isRoleError: '',
      valid: false,
      loading: true,
      allTenants: [],
      selectedTenantIds: [],
      currentTenantId: null,
      defaultTenantId: null,
    });
  }

  public get canDelete(): boolean {
    return this.data.user?.id !== undefined;
  }

  public get canSave(): boolean {
    return this.dirty && this.data.valid;
  }

  public get displayNameDirty(): boolean {
    return this.data.displayName !== this.data.user?.displayName;
  }

  public get pronounsDirty(): boolean {
    return this.data.pronouns !== this.data.user?.pronouns;
  }

  public get isSkaterDirty(): boolean {
    return this.data.isSkater !== this.data.user?.skater;
  }

  public get isContactSafeDirty(): boolean {
    return this.data.isContactSafe !== this.data.user?.contactSafe;
  }

  public get isTrainerDirty(): boolean {
    return this.data.isTrainer !== this.data.user?.trainer;
  }

  public get isBenchDirty(): boolean {
    return this.data.isBench !== this.data.user?.bench;
  }

  public get tenantsDirty(): boolean {
    const original = this.data.user?.tenantIds || [];
    const selected = this.data.selectedTenantIds;
    if (original.length !== selected.length) {
      return true;
    }
    return !original.every(id => selected.includes(id));
  }

  public get currentTenantDirty(): boolean {
    return this.data.currentTenantId !== (this.data.user?.currentTenantId ?? null);
  }

  public get dirty(): boolean {
    return this.displayNameDirty
      || this.pronounsDirty
      || this.isSkaterDirty
      || this.isContactSafeDirty
      || this.isTrainerDirty
      || this.isBenchDirty
      || this.tenantsDirty
      || this.currentTenantDirty;
  }

  public refresh(user: User | undefined): UserState {
    const normalizedUser = this.normalize(user);
    const hasDefaultTenant = this.data.defaultTenantId !== null && this.data.defaultTenantId !== undefined;
    const defaultTenantIds = !normalizedUser && hasDefaultTenant
      ? [this.data.defaultTenantId!]
      : [];
    return new UserState({
      ...this.data,
      user: normalizedUser,
      userId: normalizedUser?.id,
      username: normalizedUser?.username || '',
      displayName: normalizedUser?.displayName || '',
      pronouns: normalizedUser?.pronouns || '',
      isAdministrator: normalizedUser?.administrator || false,
      isSkater: normalizedUser?.skater || false,
      isContactSafe: normalizedUser?.contactSafe || false,
      isTrainer: normalizedUser?.trainer || false,
      isBench: normalizedUser?.bench || false,
      selectedTenantIds: normalizedUser?.tenantIds || defaultTenantIds,
      currentTenantId: normalizedUser?.currentTenantId ?? (defaultTenantIds.length > 0 ? defaultTenantIds[0] : null),
      loading: false,
    })
      .validate();
  }

  public withLoading(loading: boolean): UserState {
    return new UserState({
      ...this.data,
      loading: loading,
    });
  }

  public withQueryId(userId: number | undefined): UserState {
    return new UserState({
      ...this.data,
      userId: userId,
    });
  }

  public withDisplayName(displayName: string): UserState {
    return new UserState({
      ...this.data,
      displayName: displayName,
    }).validate();
  }

  public withPronouns(pronouns: string): UserState {
    return new UserState({
      ...this.data,
      pronouns: pronouns,
    }).validate();
  }

  public withIsSkater(isSkater: boolean): UserState {
    return new UserState({
      ...this.data,
      isSkater: isSkater,
      isContactSafe: isSkater ? this.data.isContactSafe : false,
    }).validate();
  }

  public withIsContactSafe(isContactSafe: boolean): UserState {
    return new UserState({
      ...this.data,
      isContactSafe: isContactSafe,
    }).validate();
  }

  public withIsTrainer(isTrainer: boolean): UserState {
    return new UserState({
      ...this.data,
      isTrainer: isTrainer,
    }).validate();
  }

  public withIsBench(isBench: boolean): UserState {
    return new UserState({
      ...this.data,
      isBench: isBench,
    }).validate();
  }

  public withAllTenants(tenants: Tenant[], defaultTenantId: number | null): UserState {
    const hasDefaultTenant = defaultTenantId !== null && defaultTenantId !== undefined;
    const shouldApplyDefaultTenant = !this.data.user
      && hasDefaultTenant
      && this.data.selectedTenantIds.length === 0;
    const selectedTenantIds = shouldApplyDefaultTenant
      ? [defaultTenantId!]
      : this.data.selectedTenantIds;
    const currentTenantId = shouldApplyDefaultTenant && (this.data.currentTenantId === null || this.data.currentTenantId === undefined)
      ? defaultTenantId
      : this.data.currentTenantId;
    return new UserState({
      ...this.data,
      allTenants: tenants,
      defaultTenantId: defaultTenantId,
      selectedTenantIds: selectedTenantIds,
      currentTenantId: currentTenantId,
    });
  }

  public withTenantToggle(tenantId: number, checked: boolean): UserState {
    let selectedTenantIds = [...this.data.selectedTenantIds];
    if (checked && !selectedTenantIds.includes(tenantId)) {
      selectedTenantIds.push(tenantId);
    } else if (!checked) {
      selectedTenantIds = selectedTenantIds.filter(id => id !== tenantId);
    }
    let currentTenantId = this.data.currentTenantId;
    if (currentTenantId && !selectedTenantIds.includes(currentTenantId)) {
      currentTenantId = selectedTenantIds.length > 0 ? selectedTenantIds[0] : null;
    }
    return new UserState({
      ...this.data,
      selectedTenantIds: selectedTenantIds,
      currentTenantId: currentTenantId,
    }).validate();
  }

  public withCurrentTenantId(tenantId: number | null): UserState {
    return new UserState({
      ...this.data,
      currentTenantId: tenantId,
    }).validate();
  }

  public isTenantSelected(tenantId: number): boolean {
    return this.data.selectedTenantIds.includes(tenantId);
  }

  public get selectedTenantObjects(): Tenant[] {
    return this.data.allTenants.filter(t => this.data.selectedTenantIds.includes(t.id));
  }

  private validate(): UserState {
    let displayNameError = '';
    if (this.displayNameDirty) {
      if (!this.data.displayName) {
        displayNameError = 'Display name is required';
      } else if (this.data.displayName.length < 3) {
        displayNameError = 'Display name must be at least 3 characters';
      }
    }

    let isRoleError = '';
    if (!this.data.isAdministrator && !this.data.isSkater && !this.data.isTrainer && !this.data.isBench) {
      isRoleError = 'At least one role is required';
    } else if (!this.data.isSkater && this.data.isContactSafe) {
      isRoleError = 'Contact safe can only be set for skaters';
    }

    return new UserState({
      ...this.data,
      displayNameError: displayNameError,
      isRoleError: isRoleError,
      valid: !displayNameError && !isRoleError,
    })
  }

  private normalize(user: User | undefined): User | undefined {
    if (!user) {
      return undefined;
    }

    return {
      id: user.id,
      username: user.username || '',
      displayName: user.displayName || '',
      pronouns: user.pronouns || '',
      administrator: user.administrator || false,
      skater: user.skater || false,
      contactSafe: user.contactSafe || false,
      trainer: user.trainer || false,
      bench: user.bench || false,
      tenantIds: user.tenantIds || [],
      currentTenantId: user.currentTenantId ?? null,
    };
  }
}
