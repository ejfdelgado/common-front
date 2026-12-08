import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

@Component({
    selector: 'json-path-node',
    standalone: true,
    imports: [
        CommonModule,
        MatIconModule,
    ],
    templateUrl: './json-path-node.component.html',
    styleUrls: ["./json-path-node.component.scss"],
})
export class JsonPathNodeComponent implements OnInit {

    @Input() node: any;
    // Dot separated path of this node, empty string for the root
    @Input() path: string = '';
    // Currently selected leaf path
    @Input() selectedPath: string | null = null;
    // When true objects and arrays can also be selected, not only leafs
    @Input() allowNonLeaf: boolean = false;

    @Output() pathSelected = new EventEmitter<string | null>();

    // Expanded state of each object/array child, by child path.
    // The collapse control lives in the child's row, so this node owns it.
    private expanded = new Map<string, boolean>();

    ngOnInit(): void {
        // A child starts open only if the previously selected path goes through it.
        // Computed once, so later selection changes do not collapse open children.
        if (this.isObject(this.node) || this.isArray(this.node)) {
            const keys: (string | number)[] = this.isArray(this.node)
                ? this.node.map((_: any, i: number) => i)
                : Object.keys(this.node);
            for (const key of keys) {
                const path = this.childPath(key);
                this.expanded.set(path, this.containsSelected(path));
            }
        }
    }

    isCollapsed(key: string | number): boolean {
        return this.expanded.get(this.childPath(key)) !== true;
    }

    toggle(key: string | number, event: Event) {
        // The control may be inside the row's label: do not toggle the checkbox
        event.preventDefault();
        event.stopPropagation();
        this.expanded.set(this.childPath(key), this.isCollapsed(key));
    }

    isRoot() {
        return this.path === '';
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
        if (v === null) return "null";
        if (Array.isArray(v)) return "array";
        if (typeof v === "object") return "object";
        return typeof v;
    }

    childPath(key: string | number) {
        return this.isRoot() ? `${key}` : `${this.path}.${key}`;
    }

    containsSelected(path: string) {
        const selected = this.selectedPath;
        if (!selected) return false;
        return selected === path || selected.startsWith(path + '.');
    }

    isSelected(key: string | number) {
        return this.selectedPath === this.childPath(key);
    }

    previewValue(v: any) {
        if (v === null) return 'null';
        if (typeof v === 'string') return `"${v}"`;
        return `${v}`;
    }

    toggleLeaf(key: string | number, checked: boolean) {
        this.pathSelected.emit(checked ? this.childPath(key) : null);
    }
}
