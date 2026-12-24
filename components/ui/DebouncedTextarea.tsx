import type React from 'react';
import { forwardRef, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Textarea, type TextareaProps } from './Textarea';

interface DebouncedTextareaProps extends TextareaProps {
  value: string;
  onDebouncedChange: (value: string) => void;
  debounceTimeout?: number;
  /** Changes what was typed or pasted before it is shown, for example to keep a title in one line. */
  format?: (value: string) => string;
  /** The field is as high as its text. */
  fitContent?: boolean;
}

// QNBS-v3: the web view of the Linux app does not know `field-sizing` yet, so there the height follows the text by hand.
function fitHeight(field: HTMLTextAreaElement | null): void {
  if (!field || CSS.supports?.('field-sizing', 'content')) return;
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}

function useFitHeight(fieldRef: RefObject<HTMLTextAreaElement | null>, isOn: boolean): void {
  // Without dependencies: every new text renders this component again.
  useLayoutEffect(() => {
    if (isOn) fitHeight(fieldRef.current);
  });
  useEffect(() => {
    const field = fieldRef.current;
    if (!isOn || !field) return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      fitHeight(field);
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [fieldRef, isOn]);
}

// QNBS-v3 (#344): forwards ref to the real textarea DOM node — a sibling DictationButton needs it to inject a dictated transcript, matching ManuscriptEditor's existing editorRef.
export const DebouncedTextarea = forwardRef<HTMLTextAreaElement, DebouncedTextareaProps>(
  (
    {
      value: propValue,
      onDebouncedChange,
      debounceTimeout = 750,
      format,
      fitContent = false,
      className = '',
      ...props
    },
    ref,
  ) => {
    const innerRef = useRef<HTMLTextAreaElement>(null);
    const fieldRef = (ref as RefObject<HTMLTextAreaElement | null> | null) ?? innerRef;
    useFitHeight(fieldRef, fitContent);
    const [internalValue, setInternalValue] = useState(propValue);

    // Sync with prop changes from external sources (e.g., undo/redo)
    useEffect(() => {
      setInternalValue(propValue);
    }, [propValue]);

    // Debounce and notify parent of changes
    useEffect(() => {
      const handler = setTimeout(() => {
        // If the user has typed something different from the last known prop value,
        // notify the parent component.
        if (propValue !== internalValue) {
          onDebouncedChange(internalValue);
        }
      }, debounceTimeout);

      // Cleanup: clear the timeout if the user types again.
      return () => {
        clearTimeout(handler);
      };
      // This effect runs whenever the user's input changes.
    }, [internalValue, onDebouncedChange, debounceTimeout, propValue]);

    const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      setInternalValue(format ? format(e.target.value) : e.target.value);
    };

    return (
      <Textarea
        ref={fieldRef}
        {...props}
        className={`${className} ${fitContent ? 'field-sizing-content resize-none overflow-hidden' : ''}`}
        value={internalValue}
        onChange={handleChange}
      />
    );
  },
);
DebouncedTextarea.displayName = 'DebouncedTextarea';
