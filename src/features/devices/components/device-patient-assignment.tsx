import { useState } from 'react'
import { Autocomplete, Button, Label, ListBox, SearchField } from '@heroui/react'
import { UserRound, UserRoundPlus } from 'lucide-react'
import { useAssignDevice } from '@/hooks/use-devices'
import { usePatients } from '@/hooks/use-patients'
import { patientName, patientErrorMessage } from '@/features/patients/patients'
import { translate as t } from '@/i18n'
import type { ApiDevice } from '@/services/device-services/device-services'
import { deviceErrorMessage } from '../devices'

export function DevicePatientAssignment({
  deviceId,
  organisationId,
  onAssigned,
}: {
  deviceId: string
  organisationId: string
  onAssigned: (patient: NonNullable<ApiDevice['patient']>) => void
}) {
  const patients = usePatients(organisationId)
  const assignment = useAssignDevice()
  const [patientId, setPatientId] = useState('')
  const options = (patients.data ?? [])
    .filter((patient) => !patient.organisationId || patient.organisationId === organisationId)
    .map((patient) => {
      const name = patientName(patient)
      return {
        id: patient.id,
        name,
        label: patient.mrn && name !== patient.mrn ? `${name} · ${patient.mrn}` : name,
        mrn: patient.mrn,
      }
    })
  const selected = options.find(({ id }) => id === patientId)
  const busy = assignment.isPending

  async function assign() {
    if (busy || patients.isError || !selected) return
    try {
      await assignment.mutateAsync({ id: deviceId, patientId: selected.id })
      onAssigned({ id: selected.id, firstName: selected.name, mrn: selected.mrn })
    } catch {
      // Leave the selection open for retry.
    }
  }

  return (
    <div className="device-patient-assignment">
      <div className="device-patient-assignment-controls">
        <Autocomplete
          fullWidth
          value={patientId || null}
          onChange={(key) => setPatientId(String(key ?? ''))}
          isDisabled={busy || patients.isPending || patients.isError}
          placeholder={t(patients.isPending ? 'Loading patients…' : 'Select a patient')}
        >
          <Label className="device-patient-label">{t('Assigned patient')}</Label>
          <Autocomplete.Trigger>
            <span className="flex min-w-0 items-center gap-2">
              <UserRound size={15} className="shrink-0 admin-icon-violet" aria-hidden />
              <Autocomplete.Value className="min-w-0 truncate" />
            </span>
            <Autocomplete.Indicator />
          </Autocomplete.Trigger>
          <Autocomplete.Popover className="device-patient-assignment-popover">
            <Autocomplete.Filter
              filter={(text, query) => text.toLocaleLowerCase().includes(query.toLocaleLowerCase())}
            >
              <SearchField aria-label={t('Search patients')}>
                <SearchField.Group>
                  <SearchField.SearchIcon />
                  <SearchField.Input placeholder={t('Search…')} />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
              <ListBox
                aria-label={t('Patients')}
                items={options}
                renderEmptyState={() => <p className="p-3 text-muted">{t('No patients found')}</p>}
              >
                {(option) => (
                  <ListBox.Item id={option.id} textValue={option.label}>
                    <span className="min-w-0 wrap-anywhere whitespace-normal">{option.label}</span>
                    <ListBox.ItemIndicator />
                  </ListBox.Item>
                )}
              </ListBox>
            </Autocomplete.Filter>
          </Autocomplete.Popover>
        </Autocomplete>
        <Button
          type="button"
          size="sm"
          variant="primary"
          isDisabled={!selected || patients.isError || busy}
          isPending={busy}
          onPress={() => void assign()}
        >
          <UserRoundPlus size={15} aria-hidden />
          {t('Assign patient')}
        </Button>
      </div>
      {patients.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-danger">
          <p>{t(patientErrorMessage(patients.error))}</p>
          <Button
            size="sm"
            variant="outline"
            isPending={patients.isFetching}
            onPress={() => void patients.refetch()}
          >
            {t('Try again')}
          </Button>
        </div>
      )}
      {assignment.isError && (
        <p role="alert" className="text-danger">
          {t(deviceErrorMessage(assignment.error))}
        </p>
      )}
    </div>
  )
}
