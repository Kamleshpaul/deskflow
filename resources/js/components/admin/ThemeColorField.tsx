import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isColor, toHex } from '@/lib/theme';

interface Props {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
}

/** A colour as a picker and as text, for values a picker can't hold (such as transparency). */
export default function ThemeColorField({ id, label, value, onChange }: Props) {
    return (
        <div className="grid gap-1.5">
            <Label htmlFor={id} className="text-xs font-normal text-muted-foreground">
                {label}
            </Label>
            <div className="flex items-center gap-2">
                <input
                    type="color"
                    aria-label={`Pick ${label.toLowerCase()}`}
                    value={toHex(value)}
                    onChange={(event) => onChange(event.target.value)}
                    className="size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
                />
                <Input
                    id={id}
                    value={value}
                    spellCheck={false}
                    aria-invalid={!isColor(value)}
                    onChange={(event) => onChange(event.target.value.trimStart())}
                    onBlur={() => onChange(value.trim())}
                    className="font-mono text-xs md:text-xs"
                />
            </div>
        </div>
    );
}
