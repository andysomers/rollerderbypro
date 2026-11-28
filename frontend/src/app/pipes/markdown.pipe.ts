import {Pipe, PipeTransform} from "@angular/core";
import {MarkdownTools} from "../tools/markdown.tools";

@Pipe({
  name: 'markdown',
  standalone: false
})
export class MarkdownPipe implements PipeTransform {

  transform(value: string | undefined | null): string {
    return MarkdownTools.toHtml(value);
  }
}
