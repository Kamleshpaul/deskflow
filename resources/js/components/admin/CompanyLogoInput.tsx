import { useForm, usePage } from '@inertiajs/react';
import { LoaderCircle, Trash2, Upload } from 'lucide-react';
import { useRef, type ChangeEvent } from 'react';

import CompanyLogo from '@/components/company-logo';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import type { SharedProps } from '@/types/auth';

/** Uploads or removes the company logo right away, apart from the settings form around it. */
export default function CompanyLogoInput() {
    const logoUrl = usePage<SharedProps>().props.currentCompany?.logoUrl ?? null;
    const input = useRef<HTMLInputElement>(null);
    const form = useForm({ logo: null as File | null });

    function upload(event: ChangeEvent<HTMLInputElement>) {
        const logo = event.target.files?.[0];
        // Cleared so picking the same file again still fires a change.
        event.target.value = '';

        if (!logo) {
            return;
        }

        form.transform(() => ({ logo }));
        form.post('/admin/logo', { forceFormData: true, preserveScroll: true });
    }

    function remove() {
        form.clearErrors();
        form.delete('/admin/logo', { preserveScroll: true });
    }

    return (
        <div className="grid gap-2">
            <Label htmlFor="logo">Company logo</Label>
            <div className="flex flex-wrap items-center gap-3">
                <CompanyLogo url={logoUrl} className="size-14" />
                <input
                    ref={input}
                    id="logo"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={upload}
                />
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={form.processing}
                    onClick={() => input.current?.click()}
                >
                    {form.processing ? <LoaderCircle className="animate-spin" /> : <Upload />}
                    {logoUrl ? 'Replace logo' : 'Upload logo'}
                </Button>
                {logoUrl && (
                    <Button type="button" variant="ghost" size="sm" disabled={form.processing} onClick={remove}>
                        <Trash2 /> Remove
                    </Button>
                )}
            </div>
            <p className="text-xs text-muted-foreground">
                PNG, JPG or WebP up to 2 MB. Square images look best. Saved as soon as you pick it, and shown to
                everyone in the sidebar.
            </p>
            {form.errors.logo && <p className="text-sm text-destructive">{form.errors.logo}</p>}
        </div>
    );
}
