import { CommonModule } from '@angular/common';
import { Component, Input, Output, EventEmitter, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { AskNamePopUp } from './ask-name/ask-name';
import { ConfirmDialogService } from '@services/confirm-dialog.service';
import { normalizeName } from '@tools/fieldTools';
import { coerceToJsonType, convertToJsonType, detectJsonType, JsonValueType } from './json-value-tools';

@Component({
    selector: 'json-node',
    standalone: true,
    imports: [
        CommonModule,
        MatIconModule,
        FormsModule,
    ],
    templateUrl: './json-node.component.html',
    styleUrls: ["./json-node.component.scss"],
})
export class JsonNodeComponent {

    @Input() node: any;
    @Input() key: string | number | null = null;

    @Output() nodeChange = new EventEmitter<void>();

    collapsed = false;

    constructor(
        private dialog: MatDialog,
        public confirmSrv: ConfirmDialogService,
        private cdr: ChangeDetectorRef,
    ) {

    }

    toggle() {
        this.collapsed = !this.collapsed;
    }

    isObject(v: any) {
        return v && typeof v === 'object' && !Array.isArray(v);
    }

    isArray(v: any) {
        return Array.isArray(v);
    }

    isPrimitive(v: any) {
        return !this.isObject(v) && !this.isArray(v);
    }

    objectKeys() {
        return Object.keys(this.node).sort();
    }

    detectType(v: any) {
        return detectJsonType(v);
    }

    updatePrimitive(container: any, key: any, value: any) {
        container[key] = coerceToJsonType(this.detectType(container[key]), value);
        this.nodeChange.emit();
    }

    tempPrimitiveInArray: any = undefined;
    updatePrimitiveInArray(container: any, key: any, value: any) {
        this.tempPrimitiveInArray = coerceToJsonType(this.detectType(container[key]), value);
    }
    updatePrimitiveInArrayBlur(container: any, key: any) {
        if (this.tempPrimitiveInArray === undefined) {
            return;
        }
        container[key] = this.tempPrimitiveInArray;
        this.nodeChange.emit();
        this.tempPrimitiveInArray = undefined;
    }

    renameKey(oldKey: string, newKey: string) {
        if (!newKey || newKey === oldKey)
            return;
        const value = this.node[oldKey];
        delete this.node[oldKey];
        this.node[newKey] = value;
        this.nodeChange.emit();
    }

    renameTemporal: any = undefined;
    renameKeyTemporal(oldKey: string, newKey: string) {
        if (!newKey || newKey === oldKey)
            return;
        this.renameTemporal = newKey;
    }
    renameKeyBlur(oldKey: string, newKey: any) {
        if (this.renameTemporal === undefined) {
            return;
        }
        this.renameKey(oldKey, normalizeName(this.renameTemporal));
        this.renameTemporal = undefined;
    }

    addProperty() {
        const dialogRef = this.dialog.open(AskNamePopUp, {
            width: '350px',
            autoFocus: true,
            panelClass: 'custom-emoji-picker'
        });
        dialogRef.afterClosed().subscribe((name: any) => {
            if (!name || name in this.node) return;
            const normalized = normalizeName(name);
            this.node[normalized] = null;
            this.nodeChange.emit();
            this.cdr.detectChanges();
        });
    }

    async removeProperty(key: string) {
        const confirm = await this.confirmSrv.confirm({
            title: "Sure?",
            message: "This operation can't be undone",
        });
        if (!confirm) {
            return;
        }
        delete this.node[key];
        this.nodeChange.emit();
        // Runs after an awaited dialog, outside any template event (zoneless app)
        this.cdr.markForCheck();
    }

    addArrayItem() {
        this.node.push(null);
        this.nodeChange.emit();
        this.cdr.detectChanges();
    }

    removeArrayItem(index: number) {
        this.node.splice(index, 1);
        this.nodeChange.emit();
    }

    changeType(container: any, key: any, type: JsonValueType) {
        container[key] = convertToJsonType(container[key], type);
        this.nodeChange.emit();
    }

}