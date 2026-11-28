import {User} from "../../models/user";
import {Tenant} from "../../models/tenant";

export interface ProfileData {
  username: string;
  displayName: string;
  pronouns: string;
  dirty: boolean;
  valid: boolean;
  displayNameError?: string;
  loading: boolean;
  tenants: Tenant[];
  currentTenantId: number | null;
  originalTenantId: number | null;
}

export class ProfileState {
  readonly data: ProfileData;

  constructor(data: ProfileData) {
    this.data = data;
  }

  public static create(): ProfileState {
    return new ProfileState({
      username: '',
      displayName: '',
      pronouns: '',
      dirty: false,
      valid: false,
      displayNameError: '',
      loading: true,
      tenants: [],
      currentTenantId: null,
      originalTenantId: null,
    });
  }

  public get canSave(): boolean {
    return this.data.dirty && this.data.valid;
  }

  public get showTenantSelector(): boolean {
    return this.data.tenants.length > 1;
  }

  public refresh(user: User): ProfileState {
    return new ProfileState({
      ...this.data,
      username: user.username,
      displayName: user.displayName,
      pronouns: user.pronouns,
      dirty: false,
      currentTenantId: user.currentTenantId ?? null,
      originalTenantId: user.currentTenantId ?? null,
      loading: false,
    }).validate();
  }

  public withTenants(tenants: Tenant[]): ProfileState {
    return new ProfileState({
      ...this.data,
      tenants: tenants,
    });
  }

  public withCurrentTenantId(tenantId: number | null): ProfileState {
    return new ProfileState({
      ...this.data,
      currentTenantId: tenantId,
      dirty: true,
    }).validate();
  }

  public withLoading(loading: boolean): ProfileState {
    return new ProfileState({
      ...this.data,
      loading: loading,
    });
  }

  public withDisplayName(displayName: string): ProfileState {
    return new ProfileState({
      ...this.data,
      displayName: displayName,
      dirty: true,
    }).validate();
  }

  public withPronouns(pronouns: string): ProfileState {
    return new ProfileState({
      ...this.data,
      pronouns: pronouns,
      dirty: true,
    }).validate();
  }

  private validate(): ProfileState {
    let displayNameError = '';
    if (!this.data.displayName) {
      displayNameError = 'Display name is required';
    } else if (this.data.displayName.length < 3) {
      displayNameError = 'Display name must be at least 3 characters';
    }

    return new ProfileState({
      ...this.data,
      displayNameError: displayNameError,
      valid: !displayNameError,
    })
  }
}
