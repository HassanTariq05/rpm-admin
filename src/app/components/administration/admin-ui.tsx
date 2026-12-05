import { translate as t, useAppTranslation } from '@/i18n'
import './admin-editor.css'
import { useState, type ReactNode } from 'react'
import {
  Button,
  Checkbox,
  FieldError,
  Input,
  Label,
  ListBox,
  Modal,
  Select,
  TextArea,
  TextField,
} from '@heroui/react'
import { useField } from 'formik'
import { Activity, AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react'
import { getInitials } from '@/lib/initials'
import { apiErrorMessage } from '@/lib/administration'
import { cn } from '@/lib/cn'
import { formatPhoneNumber } from '@/features/users/phone-number'

export type Choice = { id: string; label: string }

export function ChoiceField({
  label,
  value,
  onChange,
  options,
  error,
  disabled,
  placeholder = 'Select an option',
  onBlur,
  icon,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: Choice[]
  error?: string
  disabled?: boolean
  placeholder?: string
  onBlur?: () => void
  icon?: ReactNode
}) {
  useAppTranslation()

  return (
    <Select
      fullWidth
      value={value || null}
      onChange={(key) => onChange(String(key ?? ''))}
      onBlur={onBlur}
      isInvalid={!!error}
      isDisabled={disabled}
      placeholder={t(placeholder)}
    >
      <Label className="text-xs font-semibold">{t(label)}</Label>
      <Select.Trigger className="w-full">
        <span className="flex min-w-0 items-center gap-2">
          {icon && (
            <span className="shrink-0 text-muted" aria-hidden="true">
              {icon}
            </span>
          )}
          <Select.Value className="min-w-0 truncate" />
        </span>
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox items={options} aria-label={t(label)}>
          {(option) => (
            <ListBox.Item id={option.id} textValue={t(option.label)}>
              {t(option.label)}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          )}
        </ListBox>
      </Select.Popover>
      {error && <FieldError>{t(error)}</FieldError>}
    </Select>
  )
}

export function FormTextField({
  name,
  label,
  type = 'text',
  step,
  allowExponent = true,
  multiline = false,
  disabled = false,
  required = false,
  placeholder,
  icon,
  passwordToggle = false,
  callingCode,
}: {
  name: string
  label: string
  type?: string
  step?: number | 'any'
  allowExponent?: boolean
  multiline?: boolean
  disabled?: boolean
  required?: boolean
  placeholder?: string
  icon?: ReactNode
  passwordToggle?: boolean
  callingCode?: string
}) {
  useAppTranslation()

  const [visible, setVisible] = useState(false)
  const [editingPhone, setEditingPhone] = useState(false)
  const [field, meta, helpers] = useField<string>(name)
  const error = meta.touched ? meta.error : undefined
  return (
    <TextField
      name={name}
      isRequired={required}
      type={passwordToggle && visible ? 'text' : type}
      value={
        type === 'tel' && !editingPhone ? formatPhoneNumber(field.value, callingCode) : field.value
      }
      onChange={(value) => {
        if (allowExponent || !/e/i.test(value)) void helpers.setValue(value)
      }}
      onFocus={type === 'tel' ? () => setEditingPhone(true) : undefined}
      onBlur={(event) => {
        if (type === 'tel') setEditingPhone(false)
        field.onBlur(event)
      }}
      isInvalid={!!error}
      isDisabled={disabled}
    >
      <Label className="text-xs font-semibold">{t(label)}</Label>
      {multiline ? (
        <div className="relative w-full">
          {icon && (
            <span
              className="pointer-events-none absolute top-3 left-3 z-10 text-muted"
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
          <TextArea
            className={cn('w-full min-h-24', icon && 'pl-10')}
            placeholder={t(placeholder)}
          />
        </div>
      ) : (
        <div className="relative w-full">
          {icon && (
            <span
              className="pointer-events-none absolute inset-y-0 left-3 z-10 flex items-center text-muted"
              aria-hidden="true"
            >
              {icon}
            </span>
          )}
          <Input
            className={cn('w-full', icon && 'pl-10', passwordToggle && 'pr-11')}
            placeholder={t(placeholder)}
            step={step}
            onKeyDown={(event) => {
              if (!allowExponent && /^[eE]$/.test(event.key)) event.preventDefault()
            }}
            onPaste={(event) => {
              if (!allowExponent && /e/i.test(event.clipboardData.getData('text'))) {
                event.preventDefault()
              }
            }}
            autoComplete={type === 'password' ? 'new-password' : 'off'}
          />
          {passwordToggle && (
            <button
              type="button"
              aria-label={t('{{value0}} {{value1}}', {
                value0: t(visible ? 'Hide' : 'Show'),
                value1: t(label).toLowerCase(),
              })}
              aria-pressed={visible}
              disabled={disabled}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          )}
        </div>
      )}
      {error && <FieldError>{t(error)}</FieldError>}
    </TextField>
  )
}

export function FormStatusField({
  name = 'status',
  disabled = false,
}: {
  name?: string
  disabled?: boolean
}) {
  useAppTranslation()

  const [field, , helpers] = useField<string>(name)
  const active = field.value === 'active'
  return (
    <div className="admin-status-card flex min-h-16 items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
      <span className="flex items-center gap-2 text-foreground">
        <Activity size={17} className="admin-icon-teal" aria-hidden="true" />
        <span>
          <span id={`${name}-label`} className="block text-xs font-semibold">
            {t(' Status ')}
          </span>
          <span className="text-xs text-muted">{active ? t('Active') : t('Inactive')}</span>
        </span>
      </span>
      <button
        type="button"
        role="switch"
        disabled={disabled}
        aria-labelledby={`${name}-label`}
        aria-checked={active}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${active ? 'bg-success' : 'bg-muted'}`}
        onClick={() => void helpers.setValue(active ? 'inactive' : 'active')}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${active ? 'translate-x-5' : ''}`}
        />
      </button>
    </div>
  )
}

export function FormChoiceField({
  name,
  label,
  options,
  disabled,
  placeholder,
  onChange,
  icon,
}: {
  name: string
  label: string
  options: Choice[]
  disabled?: boolean
  placeholder?: string
  onChange?: (value: string) => void
  icon?: ReactNode
}) {
  useAppTranslation()

  const [field, meta, helpers] = useField<string>(name)
  return (
    <ChoiceField
      label={t(label)}
      icon={icon}
      options={options}
      value={field.value}
      error={meta.touched ? meta.error : undefined}
      disabled={disabled}
      placeholder={t(placeholder)}
      onBlur={() => void helpers.setTouched(true)}
      onChange={(value) => {
        void helpers.setValue(value)
        onChange?.(value)
      }}
    />
  )
}

export function SubmitButton({
  pending,
  children,
  ...props
}: {
  pending: boolean
  children: ReactNode
  form?: string
  disabled?: boolean
  onPress?: () => void
  type?: 'submit' | 'button'
}) {
  useAppTranslation()

  return (
    <Button
      variant="primary"
      type={props.type ?? 'submit'}
      form={props.form}
      onPress={props.onPress}
      isDisabled={pending || props.disabled}
      isPending={pending}
    >
      {pending && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
      {pending ? t('Saving…') : children}
    </Button>
  )
}

export function FormModal({
  title,
  description,
  open,
  onClose,
  pending,
  children,
  footer,
  footerStart,
  className,
  dialogClassName,
  scroll = 'inside',
  headerIcon,
  headerAction,
  cancelLabel = 'Cancel',
  preventDismiss = false,
  dismissOnBackdrop = true,
}: {
  title: string
  description?: string
  open: boolean
  onClose: () => void
  pending: boolean
  children: ReactNode
  footer: ReactNode
  footerStart?: ReactNode
  className?: string
  dialogClassName?: string
  scroll?: 'inside' | 'outside'
  headerIcon?: ReactNode
  headerAction?: ReactNode
  cancelLabel?: string
  preventDismiss?: boolean
  dismissOnBackdrop?: boolean
}) {
  useAppTranslation()
  const canDismiss = !pending && !preventDismiss

  return (
    <Modal.Backdrop
      isOpen={open}
      onOpenChange={(isOpen) => {
        if (!isOpen && canDismiss) onClose()
      }}
      isDismissable={canDismiss && dismissOnBackdrop}
      isKeyboardDismissDisabled={!canDismiss}
    >
      <Modal.Container
        className={cn('min-h-[90vh]', className)}
        size="lg"
        placement="center"
        scroll={scroll}
      >
        <Modal.Dialog className={cn('app-dialog bg-surface text-foreground', dialogClassName)}>
          <Modal.Header className={headerAction ? 'pe-28!' : undefined}>
            {headerIcon ? (
              <div className="flex items-center gap-4">
                <span className="modal-header-icon" aria-hidden="true">
                  {headerIcon}
                </span>
                <div className="min-w-0">
                  <Modal.Heading>{t(title)}</Modal.Heading>
                  {description && <p className="mt-1 text-sm text-muted">{t(description)}</p>}
                </div>
              </div>
            ) : (
              <>
                <Modal.Heading>{t(title)}</Modal.Heading>
                {description && <p className="mt-1 text-sm text-muted">{t(description)}</p>}
              </>
            )}
          </Modal.Header>
          {headerAction && (
            <div data-slot="modal-header-actions" className="absolute end-12 top-4">
              {headerAction}
            </div>
          )}
          {canDismiss && <Modal.CloseTrigger aria-label={t('Close')} />}
          <Modal.Body className="space-y-4">{children}</Modal.Body>
          <Modal.Footer>
            {footerStart && <div className="me-auto">{footerStart}</div>}
            {!preventDismiss && (
              <Button variant="ghost" onPress={onClose} isDisabled={pending}>
                {t(cancelLabel)}
              </Button>
            )}
            {footer}
          </Modal.Footer>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}

export function RequestState({
  pending,
  error,
  retry,
  children,
}: {
  pending: boolean
  error?: unknown
  retry: () => void
  children: ReactNode
}) {
  useAppTranslation()

  if (pending)
    return (
      <div
        role="status"
        className="panel flex min-h-64 items-center justify-center gap-3 text-sm text-muted"
      >
        <Loader2 size={20} className="animate-spin" />
        {t(' Loading records… ')}
      </div>
    )
  if (error)
    return (
      <div
        role="alert"
        className="panel flex min-h-48 flex-col items-center justify-center gap-3 p-6 text-center"
      >
        <AlertCircle size={24} className="text-danger" />
        <p className="text-sm">{t('Unable to load records.')}</p>
        <p className="text-xs text-muted">{t(apiErrorMessage(error))}</p>
        <Button variant="outline" onPress={retry}>
          {t(' Try again ')}
        </Button>
      </div>
    )
  return children
}

export function RecordName({ name, subtitle }: { name: string; subtitle?: string }) {
  useAppTranslation()

  return (
    <div className="flex min-w-40 items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-avatar-bg text-[11px] font-bold text-avatar-text">
        {t(getInitials(name))}
      </span>
      <span>
        <span className="block text-xs font-semibold">{name}</span>
        {subtitle && <span className="mt-0.5 block text-[11px] text-muted">{t(subtitle)}</span>}
      </span>
    </div>
  )
}

export function StatusPill({ status }: { status?: string }) {
  useAppTranslation()

  const active = status?.toLowerCase() === 'active'
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-semibold capitalize ${active ? 'bg-success-bg text-success' : 'bg-surface-muted text-muted'}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-success' : 'bg-muted'}`} />
      {status ? t(status) : t('Unknown')}
    </span>
  )
}

export function CheckField({
  label,
  icon,
  selected,
  indeterminate,
  disabled,
  onChange,
}: {
  label: string
  icon?: ReactNode
  selected: boolean
  indeterminate?: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  useAppTranslation()

  return (
    <Checkbox
      isSelected={selected}
      isIndeterminate={indeterminate}
      isDisabled={disabled}
      onChange={onChange}
    >
      <Checkbox.Content>
        <Checkbox.Control>
          <Checkbox.Indicator />
        </Checkbox.Control>
        <Label className="flex items-center gap-2 text-xs">
          {icon && <span aria-hidden="true">{icon}</span>}
          {t(label)}
        </Label>
      </Checkbox.Content>
    </Checkbox>
  )
}

export function ConfirmDelete({
  name,
  entity,
  pending,
  onClose,
  onConfirm,
  error,
}: {
  name: string
  entity: string
  pending: boolean
  onClose: () => void
  onConfirm: () => void
  error?: unknown
}) {
  useAppTranslation()

  const [confirmation, setConfirmation] = useState('')
  return (
    <FormModal
      open
      dialogClassName="admin-editor-modal"
      headerIcon={<AlertCircle size={25} />}
      scroll="outside"
      title={t('Delete {{value0}}', { value0: t(entity) })}
      description={t('Permanently delete {{value0}}? This action cannot be undone.', {
        value0: name,
      })}
      pending={pending}
      onClose={onClose}
      footer={
        <Button variant="danger" isDisabled={pending || confirmation !== name} onPress={onConfirm}>
          {pending && <Loader2 size={15} className="animate-spin" />}
          {t('Delete ')}
          {t(entity)}
        </Button>
      }
    >
      <TextField value={confirmation} onChange={setConfirmation}>
        <Label>
          {t('Type ')}
          {name} {t(' to confirm')}
        </Label>
        <Input autoComplete="off" className="w-full" placeholder={name} />
      </TextField>
      {!!error && (
        <p role="alert" className="text-sm text-danger">
          {t(apiErrorMessage(error))}
        </p>
      )}
    </FormModal>
  )
}
