from rest_framework import serializers

from .models import Tenant, User, UserEvent
from .services import log_event
from .scopes import get_scopes_for_user


class UserSerializer(serializers.ModelSerializer):
    """Serializer for user details."""

    scopes = serializers.SerializerMethodField()
    tenantIds = serializers.SerializerMethodField()
    currentTenantId = serializers.IntegerField(source='current_tenant_id', allow_null=True, read_only=True)

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'display_name',
            'pronouns',
            'is_administrator',
            'is_skater',
            'is_trainer',
            'is_bench',
            'is_contact_safe',
            'scopes',
            'tenantIds',
            'currentTenantId',
        ]
        read_only_fields = [
            'id',
            'username',
            'is_administrator',
            'is_skater',
            'is_trainer',
            'is_bench',
            'is_contact_safe',
            'scopes',
            'tenantIds',
            'currentTenantId',
        ]

    def get_scopes(self, obj):
        return get_scopes_for_user(obj)

    def get_tenantIds(self, obj):
        return list(obj.tenants.values_list('id', flat=True))


class TenantSerializer(serializers.ModelSerializer):
    """Serializer for tenant CRUD."""

    shortName = serializers.CharField(source='short_name', allow_blank=True, required=False, max_length=20)
    primaryColor = serializers.RegexField(
        source='primary_color',
        regex=r'^#[0-9a-fA-F]{6}$',
        required=False,
    )
    secondaryColor = serializers.RegexField(
        source='secondary_color',
        regex=r'^#[0-9a-fA-F]{6}$',
        required=False,
    )
    logoData = serializers.CharField(source='logo_data', allow_blank=True, required=False)

    class Meta:
        model = Tenant
        fields = [
            'id',
            'name',
            'shortName',
            'description',
            'primaryColor',
            'secondaryColor',
            'logoData',
        ]

    def validate_logoData(self, value):
        if not value:
            return value

        max_chars = 400_000
        if len(value) > max_chars:
            raise serializers.ValidationError('Logo is too large')

        lower = value.lower()
        valid_prefixes = (
            'data:image/png;base64,',
            'data:image/jpeg;base64,',
            'data:image/jpg;base64,',
            'data:image/webp;base64,',
        )
        if not lower.startswith(valid_prefixes):
            raise serializers.ValidationError('Logo must be a PNG, JPG, or WEBP image')

        return value


class CurrentUserSerializer(serializers.ModelSerializer):
    """Serializer for the current user endpoint."""

    userId = serializers.IntegerField(source='id', read_only=True)
    username = serializers.CharField(read_only=True)
    displayName = serializers.CharField(source='display_name')
    administrator = serializers.BooleanField(source='is_administrator', read_only=True)
    skater = serializers.BooleanField(source='is_skater', read_only=True)
    trainer = serializers.BooleanField(source='is_trainer', read_only=True)
    bench = serializers.BooleanField(source='is_bench', read_only=True)
    contactSafe = serializers.BooleanField(source='is_contact_safe', read_only=True)
    scopes = serializers.SerializerMethodField()
    tenantIds = serializers.SerializerMethodField()
    currentTenantId = serializers.IntegerField(source='current_tenant_id', allow_null=True, read_only=True)
    derbyNumbers = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'userId',
            'username',
            'displayName',
            'pronouns',
            'administrator',
            'skater',
            'trainer',
            'bench',
            'contactSafe',
            'scopes',
            'tenantIds',
            'currentTenantId',
            'derbyNumbers',
        ]

    def get_scopes(self, obj):
        return get_scopes_for_user(obj)

    def get_tenantIds(self, obj):
        return list(obj.tenants.values_list('id', flat=True))

    def get_derbyNumbers(self, obj):
        """The user's derby number in each of their tenants, by tenant id."""
        return dict(obj.user_tenants.values_list('tenant_id', 'derby_number'))


class AdminUserSerializer(serializers.ModelSerializer):
    """Serializer for user administration (camelCase fields to match UI).

    The username comes from Keycloak and is read-only here.
    """

    username = serializers.CharField(read_only=True)
    displayName = serializers.CharField(source='display_name')
    # Comes from the Keycloak realm role on every request (apps/authentication/keycloak.py).
    administrator = serializers.BooleanField(source='is_administrator', read_only=True)
    # Disabling goes through services.set_active, which also updates Keycloak.
    active = serializers.BooleanField(source='is_active', read_only=True)
    skater = serializers.BooleanField(source='is_skater')
    contactSafe = serializers.BooleanField(source='is_contact_safe')
    trainer = serializers.BooleanField(source='is_trainer')
    bench = serializers.BooleanField(source='is_bench')
    tenantIds = serializers.PrimaryKeyRelatedField(
        source='tenants',
        queryset=Tenant.objects.all(),
        many=True,
        required=False,
    )
    currentTenantId = serializers.PrimaryKeyRelatedField(
        source='current_tenant',
        queryset=Tenant.objects.all(),
        allow_null=True,
        required=False,
    )

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'displayName',
            'pronouns',
            'administrator',
            'active',
            'skater',
            'contactSafe',
            'trainer',
            'bench',
            'tenantIds',
            'currentTenantId',
        ]

    def validate_displayName(self, value):
        if len(value) < 3:
            raise serializers.ValidationError('Display name should be at least 3 characters')
        return value

    def validate(self, attrs):
        current_tenant = attrs.get('current_tenant', serializers.empty)
        tenants = attrs.get('tenants', serializers.empty)

        if current_tenant in (serializers.empty, None):
            return attrs

        if tenants is not serializers.empty:
            tenant_ids = {tenant.id for tenant in tenants}
            if current_tenant.id not in tenant_ids:
                raise serializers.ValidationError({
                    'currentTenantId': 'Current tenant must be one of tenantIds',
                })
            return attrs

        if self.instance and self.instance.tenants.filter(id=current_tenant.id).exists():
            return attrs

        raise serializers.ValidationError({
            'currentTenantId': 'Current tenant must be one of tenantIds',
        })

    def update(self, instance, validated_data):
        tenants_provided = 'tenants' in validated_data
        current_tenant_provided = 'current_tenant' in validated_data
        tenants = validated_data.pop('tenants', None)
        before = self._audited_values(instance)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        if tenants_provided:
            instance.tenants.set(tenants)
            # Keep current tenant consistent when tenant memberships are replaced.
            if (
                not current_tenant_provided
                and instance.current_tenant_id
                and not instance.tenants.filter(id=instance.current_tenant_id).exists()
            ):
                instance.current_tenant = None
                instance.save(update_fields=['current_tenant'])
        self._log_changes(instance, before)
        return instance

    @staticmethod
    def _audited_values(user):
        return {
            'displayName': user.display_name,
            'skater': user.is_skater,
            'contactSafe': user.is_contact_safe,
            'trainer': user.is_trainer,
            'bench': user.is_bench,
            'tenants': sorted(user.tenants.values_list('name', flat=True)),
            'currentTenant': user.current_tenant.name if user.current_tenant_id else None,
        }

    def _log_changes(self, user, before):
        after = self._audited_values(user)
        changes = {key: {'from': before[key], 'to': after[key]} for key in after if before[key] != after[key]}
        if changes:
            request = self.context.get('request')
            log_event(user, UserEvent.UPDATED, request.user if request else None, changes)


class UserListSerializer(serializers.ModelSerializer):
    """Serializer for listing users (admin view)."""

    class Meta:
        model = User
        fields = [
            'id',
            'username',
            'display_name',
            'pronouns',
            'is_administrator',
            'is_skater',
            'is_trainer',
            'is_bench',
            'is_contact_safe',
            'is_active',
        ]

