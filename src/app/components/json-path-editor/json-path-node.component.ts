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

    collapsed = true;

    ngOnInit(): void {
        // The root is always open; any other node is open only if
        // the previously selected path goes through it.
        this.collapsed = !this.isRoot() && !this.containsSelected(this.path);
    }

    toggle() {
        this.collapsed = !this.collapsed;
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
