import { useFormikContext } from 'formik'
import { Autocomplete, Button, Input, Label, ListBox, SearchField, TextField } from '@heroui/react'
import { Building2, Info, Mail, MessageSquare, Stethoscope } from 'lucide-react'
import { CheckField, ChoiceField } from '@/app/components/administration/admin-ui'
import { useAdminScope } from '@/hooks/use-administration'
import { useOrganizations } from '@/hooks/use-organizations'
import { useUsersByRoleName } from '@/hooks/use-users'
import { organizationId as getOrganizationId } from '@/lib/administration'
import { translate as t } from '@/i18n'
import type { PatientValues } from '../patients'
import { formatPhoneNumber, joinPhoneNumber } from '@/features/users/phone-number'

const consentTopics = [
  'The Medicare RPM Program Benefits and Possible Co-Pay',
  'How to revoke their participation in RPM',
  'That they are the only user who should be using the RPM device(s)',
  'That the measurements from their RPM device(s) will be transmitted electronically to be viewed by your office.',
  'That they must use the RPM device at least once per day whenever possible and will be contacted by the office to assist with their use of the device.',
  'That this RPM program is not an emergency response program, that readings may not be viewed in real-time, and that their RPM device should not be relied on in an emergency.',
]

export type PatientEditorValues = PatientValues & {
  enrollment: {
    providerId: string
    consented: boolean
    communicationConsented: boolean
  }
}

export function PatientEnrollmentFields({
  error,
  canCreateSetup,
  organizationId,
  providerLocked,
}: {
  error: string
  canCreateSetup: boolean
  organizationId: string
  providerLocked: boolean
}) {
  const { values, setFieldValue } = useFormikContext<PatientEditorValues>()
  const { enrollment } = values
  const contactPhone = values.phone.trim()
    ? formatPhoneNumber(joinPhoneNumber(values.countryCode, values.phone))
    : ''
  const { isSuperAdmin, orgId } = useAdminScope()
  const organizations = useOrganizations(isSuperAdmin)
  const providerOrg = isSuperAdmin ? organizationId : orgId
  const providerQuery = useUsersByRoleName('Provider', !!providerOrg)
  const providers = (providerQuery.data ?? [])
    .filter((user) => getOrganizationId(user) === providerOrg)
    .map(({ id, name, email }) => ({ id, label: name?.trim() || email || id }))

  function change<K extends keyof PatientEditorValues['enrollment']>(
    key: K,
    value: PatientEditorValues['enrollment'][K],
  ) {
    void setFieldValue(`enrollment.${key}`, value)
  }

  return (
    <div className="grid min-w-0 gap-5 text-sm">
      <div className="grid min-w-0 gap-2">
        <div className="flex min-w-0 flex-wrap items-end gap-3">
          {isSuperAdmin && (
            <div className="w-56 min-w-0 max-w-full">
              <ChoiceField
                label="Organization"
                icon={<Building2 size={16} className="admin-icon-blue" />}
                placeholder="Select an organization"
                value={organizationId}
                options={(organizations.data ?? []).map(({ id, name }) => ({
                  id,
                  label: name || id,
                }))}
                disabled
                onChange={() => undefined}
              />
            </div>
          )}
          <Autocomplete
            className="patient-enrollment-provider"
            isRequired
            isInvalid={!!error && !enrollment.providerId}
            value={enrollment.providerId || null}
            isDisabled={providerLocked || !providerOrg || !providers.length}
            onChange={(key) => change('providerId', String(key ?? ''))}
            placeholder={t('Select a provider')}
          >
            <Label className="text-xs font-semibold">{t('Provider')}</Label>
            <Autocomplete.Trigger className="w-full">
              <span className="flex min-w-0 items-center gap-2">
                <Stethoscope size={17} className="admin-icon-violet shrink-0" aria-hidden="true" />
                <Autocomplete.Value className="min-w-0 truncate" />
              </span>
              <Autocomplete.Indicator />
            </Autocomplete.Trigger>
            <Autocomplete.Popover className="patient-options-popover patient-enrollment-provider-popover">
              <Autocomplete.Filter
                filter={(text, query) => text.toLowerCase().includes(query.trim().toLowerCase())}
              >
                <SearchField aria-label={t('Search providers')} autoFocus>
                  <SearchField.Group>
                    <SearchField.SearchIcon />
                    <SearchField.Input placeholder={t('Search providers')} />
                    <SearchField.ClearButton />
                  </SearchField.Group>
                </SearchField>
                <ListBox
                  items={providers}
                  aria-label={t('Provider')}
                  renderEmptyState={() => (
                    <p className="p-3 text-sm text-muted">{t('No matches found.')}</p>
                  )}
                >
                  {(item) => (
                    <ListBox.Item id={item.id} textValue={item.label}>
                      <span>{item.label}</span>
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  )}
                </ListBox>
              </Autocomplete.Filter>
            </Autocomplete.Popover>
          </Autocomplete>
        </div>
        {((isSuperAdmin && organizations.isLoading) || providerQuery.isLoading) && (
          <div
            role="status"
            aria-label={t('Loading enrollment options')}
            className="h-3 w-40 max-w-full rounded bg-surface-muted motion-safe:animate-pulse"
          />
        )}
        {isSuperAdmin && organizations.isError && (
          <p role="alert" className="text-xs text-danger">
            {t('Unable to load organizations.')}{' '}
            <Button size="sm" variant="ghost" onPress={() => void organizations.refetch()}>
              {t('Try again')}
            </Button>
          </p>
        )}
        {providerQuery.isError && (
          <p role="alert" className="text-xs text-danger">
            {t('Unable to load providers.')}{' '}
            <Button size="sm" variant="ghost" onPress={() => void providerQuery.refetch()}>
              {t('Try again')}
            </Button>
          </p>
        )}
        {isSuperAdmin && organizations.isSuccess && !organizations.data.length && (
          <p className="text-xs text-muted">{t('No organizations found.')}</p>
        )}
        {providerOrg && providerQuery.isSuccess && !providers.length && (
          <p className="text-xs text-muted">{t('No providers found for this organization.')}</p>
        )}
      </div>

      <section className="grid gap-3 border-t border-border pt-4">
        <h3 className="font-semibold">{t('Patient consent')}</h3>
        <p>
          {t(
            'Please inform the patient of the following, and check below signifying their consent to participate in Remote Patient Monitoring.',
          )}
        </p>
        <div className="space-y-2 text-muted">
          <p>{t('The patient understands')}</p>
          <ul className="list-disc space-y-1 ps-5">
            {consentTopics.map((topic) => (
              <li key={topic}>{t(topic)}</li>
            ))}
          </ul>
        </div>
        <CheckField
          label="Patient has had the above explained to them, and consents to be enrolled in Remote Patient Monitoring."
          selected={enrollment.consented}
          onChange={(value) => change('consented', value)}
        />
        {!canCreateSetup && (
          <p className="text-xs text-muted">
            {t('Billing Create permission is required to record initial setup.')}
          </p>
        )}
      </section>

      <section className="grid gap-3 border-t border-border pt-4">
        <h3 className="font-semibold">{t('Patient Preferences (Optional)')}</h3>
        <CheckField
          label="The communication methods the patient has consented to for remote monitoring:"
          selected={enrollment.communicationConsented}
          onChange={(value) => change('communicationConsented', value)}
        />
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <TextField type="tel" value={contactPhone} isReadOnly>
            <Label className="flex items-center gap-2 text-xs font-semibold">
              <MessageSquare size={15} className="admin-icon-blue" aria-hidden="true" />
              {t('Phone number')}
            </Label>
            <Input />
          </TextField>
          <TextField type="email" value={values.email.trim()} isReadOnly>
            <Label className="flex items-center gap-2 text-xs font-semibold">
              <Mail size={15} className="admin-icon-teal" aria-hidden="true" />
              {t('Email address')}
            </Label>
            <Input />
          </TextField>
        </div>
      </section>

      <p className="flex items-start gap-3 rounded-xl border border-info-border bg-info-bg p-4 text-info">
        <Info size={18} className="shrink-0" aria-hidden="true" />
        {t('Initial setup code (99453) will be indicated for this patient on the billing report.')}
      </p>

      <aside className="flex min-w-0 items-start gap-3 rounded-xl border border-info-border bg-info-bg p-4 text-info">
        <Info size={18} className="shrink-0" aria-hidden="true" />
        <div className="space-y-2 text-xs leading-relaxed">
          <h3 className="font-semibold">{t('Important Notes')}</h3>
          <p>
            {t(
              "Documentation for each remote patient monitoring service must include some analysis of the transmitted data as it relates to the patient's treatment plan.",
            )}
          </p>
          <p>
            {t(
              'An interactive communication (generally a phone or video call) with the patient or their caregiver is required in order to bill for the RPM service.',
            )}
          </p>
        </div>
      </aside>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(error)}
        </p>
      )}
    </div>
  )
}
