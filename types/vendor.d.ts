// types/vendor.d.ts
declare module 'opencc-js' {
  export function Converter(options: { from: string; to: string }): (text: string) => string;
  const OpenCC: {
    Converter: typeof Converter;
  };
  export default OpenCC;
}

declare module 'turndown' {
  export interface TurndownOptions {
    headingStyle?: 'setext' | 'atx';
    hr?: string;
    bulletListMarker?: '-' | '+' | '*';
    codeBlockStyle?: 'indented' | 'fenced';
    emDelimiter?: '_' | '*';
    strongDelimiter?: '**' | '__';
  }
  export interface TurndownRule {
    filter: string | string[] | ((node: any, options: TurndownOptions) => boolean);
    replacement: (content: string, node: any, options: TurndownOptions) => string;
  }
  export default class TurndownService {
    constructor(options?: TurndownOptions);
    turndown(input: string): string;
    remove(filter: string | string[]): this;
    addRule(key: string, rule: TurndownRule): this;
  }
}