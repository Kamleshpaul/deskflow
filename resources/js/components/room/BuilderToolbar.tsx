import {
    Armchair,
    Check,
    CircleDot,
    Copy,
    DoorOpen,
    Hand,
    MousePointer2,
    Redo2,
    RotateCw,
    Rows3,
    Save,
    Trash2,
    Undo2,
} from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { BuilderTool } from '../../types/room';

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

const TOOLS: Array<{ id: BuilderTool; label: string; shortcut: string; icon: typeof MousePointer2 }> = [
    { id: 'select', label: 'Select', shortcut: 'V', icon: MousePointer2 },
    { id: 'desk', label: 'Add desk', shortcut: 'D', icon: Armchair },
    { id: 'room', label: 'Add meeting room', shortcut: 'O', icon: DoorOpen },
    { id: 'pan', label: 'Pan', shortcut: 'H', icon: Hand },
];

function asNumber(value: string, fallback: number): number {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function Shortcut({ children }: { children: string }) {
    return (
        <kbd className="rounded border border-background/25 bg-background/15 px-1 font-sans text-[10px] leading-4">
            {children}
        </kbd>
    );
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
        <div className="sticky top-0 z-30 flex flex-wrap items-center gap-2 rounded-xl border bg-background/95 p-2 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-background/80">
            <ToggleGroup
                type="single"
                size="sm"
                variant="outline"
                value={tool}
                onValueChange={(value) => value && onToolChange(value as BuilderTool)}
                aria-label="Tools"
            >
                {TOOLS.map((entry) => (
                    <Tooltip key={entry.id}>
                        <TooltipTrigger asChild>
                            <ToggleGroupItem value={entry.id} aria-label={entry.label}>
                                <entry.icon />
                            </ToggleGroupItem>
                        </TooltipTrigger>
                        <TooltipContent>
                            {entry.label} <Shortcut>{entry.shortcut}</Shortcut>
                        </TooltipContent>
                    </Tooltip>
                ))}
            </ToggleGroup>

            <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block" />

            <div className="flex items-center gap-1">
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon-sm" onClick={onUndo} disabled={!canUndo} aria-label="Undo">
                            <Undo2 />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        Undo <Shortcut>⌘Z</Shortcut>
                    </TooltipContent>
                </Tooltip>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant="ghost" size="icon-sm" onClick={onRedo} disabled={!canRedo} aria-label="Redo">
                            <Redo2 />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        Redo <Shortcut>⇧⌘Z</Shortcut>
                    </TooltipContent>
                </Tooltip>
            </div>

            <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block" />

            <Label
                htmlFor="builder-snap"
                className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground"
            >
                <Checkbox id="builder-snap" checked={snap} onCheckedChange={(value) => onSnapChange(value === true)} />
                Snap 1%
            </Label>

            <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block" />

            <div className="flex items-center gap-1.5">
                <Label htmlFor="builder-row-count" className="text-xs font-normal text-muted-foreground">
                    Row
                </Label>
                <Input
                    id="builder-row-count"
                    type="number"
                    min={1}
                    max={20}
                    value={rowCount}
                    onChange={(event) => setRowCount(asNumber(event.target.value, 1))}
                    className="h-7 w-14 text-xs"
                />
                <Label htmlFor="builder-row-gap" className="text-xs font-normal text-muted-foreground">
                    Gap
                </Label>
                <Input
                    id="builder-row-gap"
                    type="number"
                    min={3}
                    max={60}
                    value={rowSpacing}
                    onChange={(event) => setRowSpacing(asNumber(event.target.value, 12))}
                    className="h-7 w-14 text-xs"
                />
                <Button variant="outline" size="sm" onClick={() => onAddRow(rowCount, rowSpacing)}>
                    <Rows3 /> Add row
                </Button>
            </div>

            <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <Badge
                    variant={dirty ? 'default' : 'secondary'}
                    className="gap-1 text-[10px] uppercase tracking-wide"
                    aria-live="polite"
                >
                    {dirty ? (
                        <>
                            <CircleDot className="size-3" /> Unsaved
                        </>
                    ) : (
                        <>
                            <Check className="size-3" /> Saved
                        </>
                    )}
                </Badge>
                <span className="text-xs text-muted-foreground">
                    {selectionCount > 0 ? `${selectionCount} selected` : 'No selection'}
                </span>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={onRotate}
                            disabled={selectionCount === 0}
                            aria-label="Rotate selection"
                        >
                            <RotateCw /> Rotate
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        Rotate 90° <Shortcut>R</Shortcut>
                    </TooltipContent>
                </Tooltip>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={onDuplicate}
                            disabled={selectionCount === 0}
                            aria-label="Duplicate selection"
                        >
                            <Copy /> Duplicate
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        Duplicate <Shortcut>⌘D</Shortcut>
                    </TooltipContent>
                </Tooltip>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="destructive"
                            size="sm"
                            onClick={onDelete}
                            disabled={selectionCount === 0}
                            aria-label="Delete selection"
                        >
                            <Trash2 /> Delete
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>
                        Delete <Shortcut>Del</Shortcut>
                    </TooltipContent>
                </Tooltip>
                <Button size="sm" onClick={onSave} disabled={!dirty}>
                    <Save /> Save
                </Button>
            </div>
        </div>
    );
}
