import { TenantState } from './tenant.state';
import { Tenant } from '../../models/tenant';

function tenant(overrides: Partial<Tenant> = {}): Tenant {
  return {
    id: 3,
    name: 'Derby Girls',
    shortName: 'DG',
    description: 'A league',
    primaryColor: '#112233',
    secondaryColor: '#445566',
    logoData: '',
    ...overrides,
  };
}

const PNG = 'data:image/png;base64,';

describe('TenantState', () => {
  const existing = () => TenantState.create().refresh(tenant());

  describe('refresh', () => {
    it('copies the tenant into the form fields', () => {
      const state = existing();
      expect(state.data.tenantId).toBe(3);
      expect(state.data.name).toBe('Derby Girls');
      expect(state.data.shortName).toBe('DG');
      expect(state.data.primaryColor).toBe('#112233');
      expect(state.data.secondaryColor).toBe('#445566');
      expect(state.data.loading).toBe(false);
    });

    it('uses the default colors for a new tenant', () => {
      const state = TenantState.create().refresh(undefined);
      expect(state.data.primaryColor).toBe('#ff3c93');
      expect(state.data.secondaryColor).toBe('#7d9ab2');
    });

    it('is valid and clean for a saved tenant, so it cannot be saved', () => {
      const state = existing();
      expect(state.data.valid).toBe(true);
      expect(state.dirty).toBe(false);
      expect(state.canSave).toBe(false);
    });

    it('is invalid for a new tenant without a name', () => {
      const state = TenantState.create().refresh(undefined);
      expect(state.data.nameError).toBe('Name is required');
      expect(state.canSave).toBe(false);
    });
  });

  describe('canDelete', () => {
    it('is true only for a saved tenant', () => {
      expect(existing().canDelete).toBe(true);
      expect(TenantState.create().refresh(undefined).canDelete).toBe(false);
    });
  });

  describe('name', () => {
    it('requires a name', () => {
      expect(existing().withName('').data.nameError).toBe('Name is required');
    });

    it('rejects 1 character, accepts 2', () => {
      expect(existing().withName('A').data.nameError).toBe('Name must be at least 2 characters');
      expect(existing().withName('AB').data.nameError).toBe('');
    });

    it('accepts 50 characters, rejects 51', () => {
      expect(existing().withName('a'.repeat(50)).data.nameError).toBe('');
      expect(existing().withName('a'.repeat(51)).data.nameError).toBe('Name must be at most 50 characters');
    });

    it('makes the state savable when valid and changed', () => {
      const state = existing().withName('New name');
      expect(state.nameDirty).toBe(true);
      expect(state.canSave).toBe(true);
    });

    it('blocks saving when changed to an invalid value', () => {
      const state = existing().withName('A');
      expect(state.data.valid).toBe(false);
      expect(state.canSave).toBe(false);
    });
  });

  describe('short name and description', () => {
    it('allows an empty short name, 20 characters, rejects 21', () => {
      expect(existing().withShortName('').data.shortNameError).toBe('');
      expect(existing().withShortName('a'.repeat(20)).data.shortNameError).toBe('');
      expect(existing().withShortName('a'.repeat(21)).data.shortNameError).toBe('Short name must be at most 20 characters');
    });

    it('accepts 255 characters of description, rejects 256', () => {
      expect(existing().withDescription('a'.repeat(255)).data.descriptionError).toBe('');
      expect(existing().withDescription('a'.repeat(256)).data.descriptionError).toBe('Description must be at most 255 characters');
      expect(existing().withDescription('a'.repeat(256)).data.valid).toBe(false);
    });
  });

  describe('colors', () => {
    it('accepts #rrggbb in either case', () => {
      expect(existing().withPrimaryColor('#AbCdEf', '#000000').data.primaryColorError).toBe('');
    });

    it.each(['ff0000', '#ff00', '#ff00000', '#gg0000', '', '#ff 000'])('rejects %j', (color) => {
      const state = existing().withPrimaryColor(color, '#000000');
      expect(state.data.primaryColorError).toBe('Primary color must be a valid HEX color');
      expect(state.canSave).toBe(false);
    });

    it('stores the secondary color together with the primary one', () => {
      const state = existing().withPrimaryColor('#010203', '#0a0b0c');
      expect(state.data.secondaryColor).toBe('#0a0b0c');
      expect(state.primaryColorDirty).toBe(true);
    });

    it('is not dirty when the primary color goes back to the saved value', () => {
      expect(existing().withPrimaryColor('#010203', '#0a0b0c').withPrimaryColor('#112233', '#445566').primaryColorDirty).toBe(false);
    });
  });

  describe('logo', () => {
    it.each(['png', 'jpeg', 'jpg', 'webp'])('accepts a %s data url', (type) => {
      const state = existing().withLogoData(`data:image/${type};base64,AAAA`);
      expect(state.data.logoDataError).toBe('');
      expect(state.canSave).toBe(true);
    });

    it('accepts an upper case data url prefix', () => {
      expect(existing().withLogoData('DATA:IMAGE/PNG;BASE64,AAAA').data.logoDataError).toBe('');
    });

    it.each(['data:image/gif;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'http://example.com/logo.png', 'AAAA'])('rejects %j', (logo) => {
      const state = existing().withLogoData(logo);
      expect(state.data.logoDataError).toBe('Logo must be a PNG, JPG, or WEBP image');
      expect(state.canSave).toBe(false);
    });

    it('accepts a logo of 400000 characters and rejects one character more', () => {
      expect(existing().withLogoData(PNG + 'A'.repeat(400000 - PNG.length)).data.logoDataError).toBe('');
      const tooBig = existing().withLogoData(PNG + 'A'.repeat(400001 - PNG.length));
      expect(tooBig.data.logoDataError).toBe('Logo is too large');
      expect(tooBig.data.valid).toBe(false);
    });

    it('allows removing the logo again', () => {
      const state = TenantState.create().refresh(tenant({logoData: PNG + 'AAAA'})).withLogoData('');
      expect(state.data.logoDataError).toBe('');
      expect(state.logoDataDirty).toBe(true);
      expect(state.canSave).toBe(true);
    });
  });

  describe('dirty tracking', () => {
    it('flags short name and description changes', () => {
      expect(existing().withShortName('XX').shortNameDirty).toBe(true);
      expect(existing().withDescription('other').descriptionDirty).toBe(true);
      expect(existing().withDescription('other').withDescription('A league').dirty).toBe(false);
    });
  });

  describe('placeholderShortName', () => {
    it('uses the first four characters of the short name, upper case', () => {
      const state = TenantState.create().refresh(undefined).withShortName('abcdef');
      expect(state.placeholderShortName).toBe('ABCD');
    });

    it('ignores a blank short name and uses the name without spaces', () => {
      const state = TenantState.create().refresh(undefined).withShortName('   ').withName('big city derby');
      expect(state.placeholderShortName).toBe('BIGC');
    });

    it('keeps short names shorter than four characters', () => {
      expect(TenantState.create().refresh(undefined).withShortName('ab').placeholderShortName).toBe('AB');
    });

    it('falls back to TEN when there is neither short name nor name', () => {
      expect(TenantState.create().refresh(undefined).placeholderShortName).toBe('TEN');
      expect(TenantState.create().refresh(undefined).withName('   ').placeholderShortName).toBe('TEN');
    });
  });

  describe('misc', () => {
    it('withLoading and withQueryId change only their field', () => {
      const state = existing();
      expect(state.withLoading(true).data.loading).toBe(true);
      expect(state.withQueryId(9).data.tenantId).toBe(9);
      expect(state.withQueryId(9).data.name).toBe('Derby Girls');
    });
  });
});
