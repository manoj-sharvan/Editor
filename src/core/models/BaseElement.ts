export interface BaseElement {
    id: string;
    name?: string;
    type: string;
    visible: boolean;
    selected: boolean;
    prototype: string;
    misc?: Record<string, any>;
    properties?: Record<string, any>;
}
