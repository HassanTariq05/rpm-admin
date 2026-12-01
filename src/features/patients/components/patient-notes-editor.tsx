import { useEffect } from 'react'
import { useField, useFormikContext } from 'formik'
import { Button } from '@heroui/react'
import { EditorContent, useEditor, useEditorState, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {
  Bold,
  ClipboardList,
  Italic,
  Underline,
  Strikethrough,
  List,
  ListOrdered,
  Quote,
  Undo2,
  Redo2,
  RemoveFormatting,
} from 'lucide-react'
import { translate as t, useAppTranslation } from '@/i18n'
import { isRichTextNote } from '../report-notes'

// Treat legacy plain text as text nodes so literal angle brackets are preserved.
function initialContent(value: string): string | JSONContent {
  if (isRichTextNote(value)) return value
  return {
    type: 'doc',
    content: (value || '').split(/\r?\n/).map((line) => ({
      type: 'paragraph',
      ...(line ? { content: [{ type: 'text', text: line }] } : {}),
    })),
  }
}
export function PatientNotesEditor({
  label = 'Notes',
  showLabel = true,
  showIcon = true,
  disabled = false,
  generatingSummary = false,
}: {
  label?: string
  showLabel?: boolean
  showIcon?: boolean
  disabled?: boolean
  generatingSummary?: boolean
}) {
  useAppTranslation()
  const [field, meta, helpers] = useField<string>('notes')
  const { isSubmitting } = useFormikContext()
  const editable = !disabled && !isSubmitting
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: false,
      }),
    ],
    content: initialContent(field.value),
    editable,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        role: 'textbox',
        'aria-label': t(label),
        'aria-placeholder': t(generatingSummary ? 'Generating...' : 'Enter notes'),
        'aria-multiline': 'true',
        class: 'patient-rich-text-content',
      },
    },
    onUpdate: ({ editor: current }) => {
      void helpers.setValue(current.isEmpty ? '' : current.getHTML())
    },
    onBlur: () => {
      void helpers.setTouched(true)
    },
  })
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      isEmpty: current?.isEmpty,
      bold: current?.isActive('bold'),
      italic: current?.isActive('italic'),
      underline: current?.isActive('underline'),
      strike: current?.isActive('strike'),
      bullet: current?.isActive('bulletList'),
      ordered: current?.isActive('orderedList'),
      quote: current?.isActive('blockquote'),
      undo: current?.can().undo(),
      redo: current?.can().redo(),
    }),
  })
  useEffect(() => {
    if (editor && field.value !== (editor.isEmpty ? '' : editor.getHTML()))
      editor.commands.setContent(initialContent(field.value), { emitUpdate: false })
  }, [editor, field.value])
  useEffect(() => {
    editor?.setEditable(editable, false)
  }, [editor, editable])
  const tools = [
    {
      label: 'Bold',
      icon: Bold,
      active: state?.bold,
      run: () => editor?.chain().focus().toggleBold().run(),
    },
    {
      label: 'Italic',
      icon: Italic,
      active: state?.italic,
      run: () => editor?.chain().focus().toggleItalic().run(),
    },
    {
      label: 'Underline',
      icon: Underline,
      active: state?.underline,
      run: () => editor?.chain().focus().toggleUnderline().run(),
    },
    {
      label: 'Strikethrough',
      icon: Strikethrough,
      active: state?.strike,
      run: () => editor?.chain().focus().toggleStrike().run(),
    },
    {
      label: 'Bullet list',
      icon: List,
      active: state?.bullet,
      run: () => editor?.chain().focus().toggleBulletList().run(),
    },
    {
      label: 'Numbered list',
      icon: ListOrdered,
      active: state?.ordered,
      run: () => editor?.chain().focus().toggleOrderedList().run(),
    },
    {
      label: 'Quote',
      icon: Quote,
      active: state?.quote,
      run: () => editor?.chain().focus().toggleBlockquote().run(),
    },
    {
      label: 'Clear formatting',
      icon: RemoveFormatting,
      run: () => editor?.chain().focus().unsetAllMarks().clearNodes().run(),
    },
    {
      label: 'Undo',
      icon: Undo2,
      disabled: !state?.undo,
      run: () => editor?.chain().focus().undo().run(),
    },
    {
      label: 'Redo',
      icon: Redo2,
      disabled: !state?.redo,
      run: () => editor?.chain().focus().redo().run(),
    },
  ]
  return (
    <div className="patient-rich-text-field">
      {showLabel && (
        <label className="text-xs font-semibold" onClick={() => editor?.commands.focus()}>
          {t(label)}
        </label>
      )}
      <div className="patient-rich-text-editor">
        <div role="group" aria-label={t('Text formatting')} className="patient-rich-text-toolbar">
          {tools.map(({ label, icon: Icon, active, disabled, run }) => (
            <span key={label} title={t(label)}>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                isIconOnly
                aria-label={t(label)}
                aria-pressed={active}
                isDisabled={!editor || !editable || disabled}
                onMouseDown={(event) => event.preventDefault()}
                onPress={run}
              >
                <Icon size={16} />
              </Button>
            </span>
          ))}
        </div>
        <div className="patient-rich-text-surface">
          {showIcon && (
            <ClipboardList
              size={17}
              className="pointer-events-none absolute start-4 top-5 admin-icon-violet"
              aria-hidden="true"
            />
          )}
          <EditorContent editor={editor} />
          {(state?.isEmpty ?? !field.value.trim()) &&
            (generatingSummary ? (
              <span className="patient-rich-text-placeholder" role="status">
                <span className="patient-report-summary-shimmer">{t('Generating...')}</span>
              </span>
            ) : (
              <span className="patient-rich-text-placeholder" aria-hidden="true">
                {t('Enter notes')}
              </span>
            ))}
        </div>
      </div>
      {meta.touched && meta.error && (
        <p role="alert" className="text-xs text-danger">
          {t(meta.error)}
        </p>
      )}
    </div>
  )
}
