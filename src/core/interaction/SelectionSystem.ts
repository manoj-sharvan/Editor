export class SelectionSystem {
    private selectedId: string | null = null;
    private onSelectionChange: (id: string | null) => void;

    constructor(callback: (id: string | null) => void) {
        this.onSelectionChange = callback;
    }

    public select(id: string | null) {
        if (this.selectedId === id) return;
        this.selectedId = id;
        this.onSelectionChange(id);
    }

    public getSelectedId(): string | null {
        return this.selectedId;
    }

    public isSelected(id: string): boolean {
        return this.selectedId === id;
    }

    public clear() {
        this.select(null);
    }
}
