# Animated Captions para After Effects (v1.0)

Extensão CEP para o Adobe After Effects que automatiza a criação de legendas animadas com estilos dinâmicos.

## Instalação (Windows)
1. Transfira o ficheiro `AnimatedCaptions_AfterEffects_v1.0.zip` na secção **Releases**.
2. Extraia todo o conteúdo do `.zip` para uma pasta.
3. Execute o ficheiro **`Instalar Animated Captions.vbs`** com um duplo clique.
4. Reinicie o Adobe After Effects e abra o painel em **Janela > Extensões**.

## Desinstalação
Execute o ficheiro **`Desinstalar Animated Captions.vbs`** incluído na pasta.

## Estrutura do Projeto
- `sistema/panel/` — Interface CEP (`index.html`, `index.js`, `manifest.xml` e `hostscript.jsx`).
- `sistema/engine/` — Motor auxiliar e biblioteca de estilos (`helper.js` e `viralStyles.js`).
- `sistema/instalar.ps1` e `desinstalar.ps1` — Scripts de instalação e remoção.
