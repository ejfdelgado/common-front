import {
    ChangeDetectorRef,
    Component,
    Input
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { ConditionEditorComponent } from '@components/condition-editor/condition-editor.component';
import { ConfirmDialogService } from 'src/app/services/confirm-dialog.service';
import {
    CompositeConditionDataType,
    ConditionDataType,
    GROUP_OPERATOR_TYPE,
    GroupConditionDataType,
    GroupOperatorType,
    LeafConditionDataType,
    NEGATION_TYPE,
    compositeConditionToText,
} from 'ejfdelgado-common-ts';

// Edits, in place, the list of a group of conditions: its leaves use app-condition-editor
// and its inner groups use this same component, nested inside the row of the item.
@Component({
    selector: 'app-composite-condition-group',
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        MatIconModule,
        ConditionEditorComponent,
    ],
    templateUrl: './composite-condition-group.component.html',
    styleUrls: ['./composite-condition-group.component.scss'],
})
export class CompositeConditionGroupComponent {

    @Input({ required: true }) group!: GroupConditionDataType;
    // Json used to pick the variables paths
    @Input() json: any = {};
    // The root group is the outer one of the dialog
    @Input() root = false;

    readonly operatorType = GROUP_OPERATOR_TYPE;
    readonly negationType = NEGATION_TYPE;

    constructor(
        private confirmDialog: ConfirmDialogService,
        private cdr: ChangeDetectorRef,
    ) { }

    static emptyLeaf(): LeafConditionDataType {
        return { kind: 'LEAF', operator: 'AND', ...ConditionEditorComponent.emptyValue() };
    }

    static emptyGroup(): GroupConditionDataType {
        return { kind: 'GROUP', operator: 'AND', negated: false, list: [] };
    }

    asGroup(item: CompositeConditionDataType): GroupConditionDataType {
        return item as GroupConditionDataType;
    }

    // NEGATION_TYPE uses '' and '!' while group.negated is a boolean
    negationValue(): string {
        return this.group.negated ? '!' : '';
    }

    changeNegation(negation: string) {
        this.group.negated = negation === '!';
    }

    operatorValue(item: CompositeConditionDataType): GroupOperatorType {
        return item.operator === 'OR' ? 'OR' : 'AND';
    }

    changeOperator(item: CompositeConditionDataType, operator: GroupOperatorType) {
        item.operator = operator;
    }

    // Updated in place, so the item keeps its kind, its operator and its identity in the list
    changeLeaf(item: CompositeConditionDataType, condition: ConditionDataType) {
        Object.assign(item, condition);
    }

    addLeaf() {
        this.group.list.push(CompositeConditionGroupComponent.emptyLeaf());
    }

    addGroup() {
        this.group.list.push(CompositeConditionGroupComponent.emptyGroup());
    }

    // The operators stay in their rows and only the conditions move,
    // so "a OR b" moving b up becomes "b OR a" and keeps its meaning
    move(index: number, delta: -1 | 1) {
        const list = this.group.list;
        const other = index + delta;
        if (other < 0 || other >= list.length) {
            return;
        }
        const item = list[index];
        const target = list[other];
        const itemOperator = item.operator;
        item.operator = target.operator;
        target.operator = itemOperator;
        list[index] = target;
        list[other] = item;
    }

    async remove(item: CompositeConditionDataType) {
        const isGroup = item.kind === 'GROUP';
        const text = compositeConditionToText(item);
        const confirmed = await this.confirmDialog.confirm({
            title: isGroup ? 'Delete group' : 'Delete condition',
            message: isGroup
                ? `Delete this group and its ${item.list.length} item(s)? ${text}`
                : `Delete this condition? ${text}`,
            acceptText: 'Delete',
            declineText: 'Cancel',
        });
        if (!confirmed) {
            return;
        }
        // Looked up again: the list may have changed while the confirmation was open
        const index = this.group.list.indexOf(item);
        if (index >= 0) {
            this.group.list.splice(index, 1);
        }
        // The confirmation resolves outside any template event and the app is zoneless
        this.cdr.markForCheck();
    }
}
