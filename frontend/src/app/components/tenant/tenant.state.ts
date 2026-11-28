import {Tenant} from "../../models/tenant";

export interface TenantData {
  tenantId?: number;
  tenant?: Tenant;
  name: string;
  shortName: string;
  description: string;
  primaryColor: string;
  secondaryColor: string;
  logoData: string;
  nameError?: string;
  shortNameError?: string;
  descriptionError?: string;
  primaryColorError?: string;
  logoDataError?: string;
  valid: boolean;
  loading: boolean;
}

export class TenantState {
  private static readonly defaultPrimary = '#ff3c93';
  private static readonly defaultSecondary = '#7d9ab2';

  readonly data: TenantData;

  constructor(data: TenantData) {
    this.data = data;
  }

  public static create(): TenantState {
    return new TenantState({
      tenantId: undefined,
      tenant: undefined,
      name: '',
      shortName: '',
      description: '',
      primaryColor: TenantState.defaultPrimary,
      secondaryColor: TenantState.defaultSecondary,
      logoData: '',
      nameError: '',
      shortNameError: '',
      descriptionError: '',
      primaryColorError: '',
      logoDataError: '',
      valid: false,
      loading: true,
    });
  }

  public get canSave(): boolean {
    return this.dirty && this.data.valid;
  }

  public get canDelete(): boolean {
    return this.data.tenant?.id !== undefined;
  }

  public get nameDirty(): boolean {
    return this.data.name !== (this.data.tenant?.name || '');
  }

  public get descriptionDirty(): boolean {
    return this.data.description !== (this.data.tenant?.description || '');
  }

  public get shortNameDirty(): boolean {
    return this.data.shortName !== (this.data.tenant?.shortName || '');
  }

  public get primaryColorDirty(): boolean {
    return this.data.primaryColor !== (this.data.tenant?.primaryColor || TenantState.defaultPrimary);
  }

  public get logoDataDirty(): boolean {
    return this.data.logoData !== (this.data.tenant?.logoData || '');
  }

  public get dirty(): boolean {
    return this.nameDirty
      || this.shortNameDirty
      || this.descriptionDirty
      || this.primaryColorDirty
      || this.logoDataDirty;
  }

  public refresh(tenant: Tenant | undefined): TenantState {
    return new TenantState({
      ...this.data,
      tenant: tenant,
      tenantId: tenant?.id,
      name: tenant?.name || '',
      shortName: tenant?.shortName || '',
      description: tenant?.description || '',
      primaryColor: tenant?.primaryColor || TenantState.defaultPrimary,
      secondaryColor: tenant?.secondaryColor || TenantState.defaultSecondary,
      logoData: tenant?.logoData || '',
      loading: false,
    }).validate();
  }

  public withLoading(loading: boolean): TenantState {
    return new TenantState({
      ...this.data,
      loading: loading,
    });
  }

  public withQueryId(tenantId: number | undefined): TenantState {
    return new TenantState({
      ...this.data,
      tenantId: tenantId,
    });
  }

  public withName(name: string): TenantState {
    return new TenantState({
      ...this.data,
      name: name,
    }).validate();
  }

  public withShortName(shortName: string): TenantState {
    return new TenantState({
      ...this.data,
      shortName: shortName,
    }).validate();
  }

  public withDescription(description: string): TenantState {
    return new TenantState({
      ...this.data,
      description: description,
    }).validate();
  }

  public withPrimaryColor(primaryColor: string, secondaryColor: string): TenantState {
    return new TenantState({
      ...this.data,
      primaryColor: primaryColor,
      secondaryColor: secondaryColor,
    }).validate();
  }

  public withLogoData(logoData: string): TenantState {
    return new TenantState({
      ...this.data,
      logoData: logoData,
    }).validate();
  }

  public get placeholderShortName(): string {
    const shortName = this.data.shortName.trim();
    if (shortName) {
      return shortName.slice(0, 4).toUpperCase();
    }
    const compactName = this.data.name.replace(/\s+/g, '').toUpperCase();
    if (!compactName) {
      return 'TEN';
    }
    return compactName.slice(0, 4);
  }

  private validate(): TenantState {
    let nameError = '';
    if (!this.data.name) {
      nameError = 'Name is required';
    } else if (this.data.name.length < 2) {
      nameError = 'Name must be at least 2 characters';
    } else if (this.data.name.length > 50) {
      nameError = 'Name must be at most 50 characters';
    }

    let descriptionError = '';
    if (this.data.description.length > 255) {
      descriptionError = 'Description must be at most 255 characters';
    }

    let shortNameError = '';
    if (this.data.shortName.length > 20) {
      shortNameError = 'Short name must be at most 20 characters';
    }

    const colorRegex = /^#[0-9a-fA-F]{6}$/;
    let primaryColorError = '';
    if (!colorRegex.test(this.data.primaryColor)) {
      primaryColorError = 'Primary color must be a valid HEX color';
    }

    let logoDataError = '';
    if (this.data.logoData.length > 0) {
      const lower = this.data.logoData.toLowerCase();
      const validLogo = lower.startsWith('data:image/png;base64,')
        || lower.startsWith('data:image/jpeg;base64,')
        || lower.startsWith('data:image/jpg;base64,')
        || lower.startsWith('data:image/webp;base64,');
      if (!validLogo) {
        logoDataError = 'Logo must be a PNG, JPG, or WEBP image';
      } else if (this.data.logoData.length > 400000) {
        logoDataError = 'Logo is too large';
      }
    }

    return new TenantState({
      ...this.data,
      nameError: nameError,
      shortNameError: shortNameError,
      descriptionError: descriptionError,
      primaryColorError: primaryColorError,
      logoDataError: logoDataError,
      valid: !nameError
        && !shortNameError
        && !descriptionError
        && !primaryColorError
        && !logoDataError,
    });
  }
}
