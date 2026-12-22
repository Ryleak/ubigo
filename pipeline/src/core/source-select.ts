/**
 * Kaynağın hangi ağdan okunduğu. `home`: site GitHub'ın bulut sunucularını geri çeviriyor ama ev
 * ağından aynı açık kimlikle (UbigoBot) okunuyor; GitHub akışı bu kaynağa hiç istek atmaz.
 */
export type SourceNetwork = 'home';

/**
 * `--sources=` seçimi: verilmezse ev kaynakları dışında hepsi, `home` yalnız ev kaynakları,
 * aksi halde virgülle ayrılmış kaynak adları.
 */
export function selectSource(
  name: string,
  network: SourceNetwork | undefined,
  selection: string | undefined,
): boolean {
  if (selection === undefined) return network !== 'home';
  if (selection === 'home') return network === 'home';
  return selection
    .split(',')
    .map((s) => s.trim())
    .includes(name);
}
