import {
    ChangeDetectorRef,
    Component,
    Input,
    forwardRef
} from '@angular/core';
import {
    ControlValueAccessor,
    NG_VALUE_ACCESSOR
} from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { JsonPathDialog, JsonPathDialogData } from './json-path-dialog/json-path-dialog';

@Component({
    selector: 'json-path-editor',
    standalone: true,
    imports: [
        CommonModule,
        MatIconModule,
    ],
    templateUrl: './json-path-editor.component.html',
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => JsonPathEditorComponent),
            multi: true
        }
    ],
    styleUrls: ["./json-path-editor.component.scss"],
})
export class JsonPathEditorComponent implements ControlValueAccessor {

    @Input() placeholder: string | null = '';
    // The json used to pick the path from
    @Input() json: any = {};
    // When true objects and arrays can also be selected, not only leafs
    @Input() allowNonLeaf: boolean = false;

    value: string | null = null;
    disabled = false;

    onChange: any = () => { };
    onTouched: any = () => { };

    constructor(
        private dialog: MatDialog,
        private cdr: ChangeDetectorRef,
    ) { }

    writeValue(obj: any): void {
        this.value = typeof obj === 'string' && obj.length > 0 ? obj : null;
    }

    registerOnChange(fn: any): void {
        this.onChange = fn;
    }

    registerOnTouched(fn: any): void {
        this.onTouched = fn;
    }

    setDisabledState(isDisabled: boolean): void {
        this.disabled = isDisabled;
    }

    edit() {
        if (this.disabled) {
            return;
        }
        const data: JsonPathDialogData = {
            json: this.json ?? {},
            path: this.value,
            title: this.placeholder,
            allowNonLeaf: this.allowNonLeaf,
        };
        const dialogRef = this.dialog.open(JsonPathDialog, {
            width: '500px',
            autoFocus: false,
            data,
        });
        dialogRef.afterClosed().subscribe((result: { path: string | null } | undefined) => {
            this.onTouched();
            if (!result) {
                this.cdr.markForCheck();
                return;
            }
            this.value = result.path;
            this.onChange(this.value);
            // afterClosed runs outside any template event and the app is zoneless:
            // mark this view and all its ancestors dirty so the next tick refreshes them
            // (detectChanges would only refresh this subtree, leaving parents stale -> NG0100)
            this.cdr.markForCheck();
        });
    }

}
