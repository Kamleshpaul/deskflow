import { addYears, format, parseISO, subYears } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import { useState } from 'react';
import type { Matcher } from 'react-day-picker';

import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

interface Props {
    id: string;
    /** `yyyy-MM-dd`, or empty for no date. */
    value: string;
    onChange: (value: string) => void;
    /** The first and last day to pick, as `yyyy-MM-dd`. */
    min?: string;
    max?: string;
    /** Offers a button that empties the field. */
    clearable?: boolean;
}

const ISO_DAY = 'yyyy-MM-dd';

/** shadcn's date picker, reading and writing the same strings as `<input type="date">`. */
export default function DatePicker({ id, value, onChange, min, max, clearable = false }: Props) {
    const [open, setOpen] = useState(false);

    const selected = value ? parseISO(value) : undefined;
    const today = format(new Date(), ISO_DAY);
    const todayAllowed = (!min || today >= min) && (!max || today <= max);
    const disabled: Matcher[] = [
        ...(min ? [{ before: parseISO(min) }] : []),
        ...(max ? [{ after: parseISO(max) }] : []),
    ];

    function pick(next: string) {
        onChange(next);
        setOpen(false);
    }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <Button
                    id={id}
                    type="button"
                    variant="outline"
                    className={cn('w-full justify-between font-normal', !selected && 'text-muted-foreground')}
                >
                    {selected ? format(selected, 'd MMM yyyy') : 'Pick a date'}
                    <CalendarIcon className="text-muted-foreground" />
                </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto gap-0 p-0">
                <Calendar
                    mode="single"
                    autoFocus
                    weekStartsOn={1}
                    captionLayout="dropdown"
                    startMonth={min ? parseISO(min) : subYears(selected ?? new Date(), 5)}
                    endMonth={max ? parseISO(max) : addYears(selected ?? new Date(), 2)}
                    defaultMonth={selected ?? (todayAllowed ? new Date() : parseISO(min && today < min ? min : max!))}
                    selected={selected}
                    // Picking the chosen day again reports no date; it just closes instead.
                    onSelect={(day) => pick(day ? format(day, ISO_DAY) : value)}
                    disabled={disabled}
                />
                {(clearable || todayAllowed) && (
                    <div className="flex justify-between border-t p-1.5">
                        {clearable && (
                            <Button type="button" variant="ghost" size="sm" disabled={!value} onClick={() => pick('')}>
                                Clear
                            </Button>
                        )}
                        {todayAllowed && (
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="ml-auto"
                                onClick={() => pick(today)}
                            >
                                Today
                            </Button>
                        )}
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
}
