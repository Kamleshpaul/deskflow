import { useState } from 'react';

import type { BuilderTool } from '../../types/floor';

interface BuilderToolbarProps {
    tool: BuilderTool;
    onToolChange: (tool: BuilderTool) => void;
    snap: boolean;
    onSnapChange: (snap: boolean) => void;
    canUndo: boolean;
    canRedo: boolean;
    onUndo: () => void;
    onRedo: () => void;
    dirty: boolean;
    onSave: () => void;
    onAddRow: (count: number, spacing: number) => void;
    selectionCount: number;
    onDelete: () => void;
    onDuplicate: () => void;
    onRotate: () => void;
}

const TOOLS: Array<{ id: BuilderTool; label: string }> = [
    { id: 'select', label: 'Select' },
    { id: 'desk', label: 'Add desk' },
    { id: 'room', label: 'Add room' },
    { id: 'pan', label: 'Pan' },
];

const BUTTON_BASE =
    'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40';

const NUMBER_INPUT =
    'w-14 rounded-md border border-slate-300 px-1.5 py-1 text-xs text-slate-900 outline-none focus:border-indigo-500';

function buttonClass(active = false): string {
    return `${BUTTON_BASE} ${
        active
            ? 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
    }`;
}

function asNumber(value: string, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

export default function BuilderToolbar({
    tool,
    onToolChange,
    snap,
    onSnapChange,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    dirty,
    onSave,
    onAddRow,
    selectionCount,
    onDelete,
    onDuplicate,
    onRotate,
}: BuilderToolbarProps) {
    const [rowCount, setRowCount] = useState(5);
    const [rowSpacing, setRowSpacing] = useState(12);

    return (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Tools">
                {TOOLS.map((entry) => (
                    <button
                        key={entry.id}
                        type="button"
                        aria-pressed={tool === entry.id}
                        onClick={() => onToolChange(entry.id)}
                        className={buttonClass(tool === entry.id)}
                    >
                        {entry.label}
                    </button>
                ))}
            </div>

            <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />

            <div className="flex items-center gap-1">
                <button
                    type="button"
                    onClick={onUndo}
                    disabled={!canUndo}
                    className={buttonClass()}
                    title="Undo (Ctrl/Cmd+Z)"
                >
                    Undo
                </button>
                <button
                    type="button"
                    onClick={onRedo}
                    disabled={!canRedo}
                    className={buttonClass()}
                    title="Redo (Shift+Ctrl/Cmd+Z)"
                >
                    Redo
                </button>
            </div>

            <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />

            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <input
                    type="checkbox"
                    checked={snap}
                    onChange={(event) => onSnapChange(event.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-indigo-600"
                />
                Snap 1%
            </label>

            <div className="mx-1 hidden h-6 w-px bg-slate-200 sm:block" />

            <div className="flex items-center gap-1 text-xs text-slate-600">
                <label className="inline-flex items-center gap-1">
                    Row
                    <input
                        type="number"
                        min={1}
                        max={20}
                        value={rowCount}
                        onChange={(event) => setRowCount(asNumber(event.target.value, 1))}
                        className={NUMBER_INPUT}
                        aria-label="Seats in row"
                    />
                </label>
                <label className="inline-flex items-center gap-1">
                    gap
                    <input
                        type="number"
                        min={3}
                        max={60}
                        value={rowSpacing}
                        onChange={(event) => setRowSpacing(asNumber(event.target.value, 12))}
                        className={NUMBER_INPUT}
                        aria-label="Row spacing in percent"
                    />
                </label>
                <button type="button" onClick={() => onAddRow(rowCount, rowSpacing)} className={buttonClass()}>
                    Add row
                </button>
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500">
                    {selectionCount > 0 ? `${selectionCount} selected` : 'No selection'}
                </span>
                <button
                    type="button"
                    onClick={onRotate}
                    disabled={selectionCount === 0}
                    className={buttonClass()}
                    title="Rotate 90° (R)"
                >
                    Rotate
                </button>
                <button
                    type="button"
                    onClick={onDuplicate}
                    disabled={selectionCount === 0}
                    className={buttonClass()}
                    title="Duplicate (Ctrl/Cmd+D)"
                >
                    Duplicate
                </button>
                <button
                    type="button"
                    onClick={onDelete}
                    disabled={selectionCount === 0}
                    className={buttonClass()}
                    title="Delete (Del)"
                >
                    Delete
                </button>
                <button
                    type="button"
                    onClick={onSave}
                    disabled={!dirty}
                    className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    Save layout
                    {dirty && <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden />}
                </button>
            </div>
        </div>
    );
}
