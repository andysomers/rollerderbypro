export interface Color {
  // Missing when the color is no longer in the list: games keep their own copy.
  id?: number;
  code: string;
  name: string;
  hex: string;
}
