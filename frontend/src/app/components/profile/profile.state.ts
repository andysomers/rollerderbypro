import {User} from "../../models/user";
import {Tenant} from "../../models/tenant";

export interface ProfileData {
  username: string;
  displayName: string;
  pronouns: string;
  derbyNumbers: Record<number, string>; // By tenant id
  originalDerbyNumbers: Record<number, string>;
  derbyNumberForAll: boolean;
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
      derbyNumbers: {},
      originalDerbyNumbers: {},
      derbyNumberForAll: true,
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

  /** The derby number in the active tenant. */
  public get derbyNumber(): string {
    return this.data.derbyNumbers[this.data.currentTenantId!] ?? '';
  }

  public get showDerbyNumber(): boolean {
    return this.data.currentTenantId !== null && this.data.currentTenantId in this.data.derbyNumbers;
  }

  public get showDerbyNumberForAll(): boolean {
    return Object.keys(this.data.derbyNumbers).length > 1;
  }

  public get changedDerbyNumbers(): Record<number, string> {
    return Object.fromEntries(Object.entries(this.data.derbyNumbers)
      .filter(([tenantId, derbyNumber]) => derbyNumber !== this.data.originalDerbyNumbers[Number(tenantId)]));
  }

  public refresh(user: User): ProfileState {
    return new ProfileState({
      ...this.data,
      username: user.username,
      displayName: user.displayName,
      pronouns: user.pronouns,
      derbyNumbers: user.derbyNumbers ?? {},
      originalDerbyNumbers: user.derbyNumbers ?? {},
      derbyNumberForAll: !ProfileState.hasDifferentNumbers(user.derbyNumbers ?? {}),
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

  public withDerbyNumber(derbyNumber: string): ProfileState {
    return new ProfileState({
      ...this.data,
      derbyNumbers: this.data.derbyNumberForAll
        ? this.toDerbyNumberForAll(derbyNumber)
        : {...this.data.derbyNumbers, [this.data.currentTenantId!]: derbyNumber},
      dirty: true,
    }).validate();
  }

  public withDerbyNumberForAll(forAll: boolean): ProfileState {
    return new ProfileState({
      ...this.data,
      derbyNumberForAll: forAll,
      // Unchecking brings back the saved numbers of the other tenants
      derbyNumbers: forAll
        ? this.toDerbyNumberForAll(this.derbyNumber)
        : {...this.data.originalDerbyNumbers, [this.data.currentTenantId!]: this.derbyNumber},
      dirty: true,
    }).validate();
  }

  /** Whether someone chose another number in some tenants; tenants without a number don't count. */
  private static hasDifferentNumbers(derbyNumbers: Record<number, string>): boolean {
    return new Set(Object.values(derbyNumbers).filter(derbyNumber => !!derbyNumber)).size > 1;
  }

  private toDerbyNumberForAll(derbyNumber: string): Record<number, string> {
    return Object.fromEntries(Object.keys(this.data.derbyNumbers).map(tenantId => [tenantId, derbyNumber]));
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
