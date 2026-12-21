# Tagmar — Tesouro do Grupo

Recurso nativo de Tagmar XXX e Tagmar 3ER Oficial para Foundry VTT 14.

## Primeiros passos

1. O recurso vem ativo. O mestre pode desativá-lo nas configurações do sistema e recarregar o mundo. Se você já usava o módulo separado, desative a cópia antiga. Os baús existentes continuam disponíveis no mesmo mundo.
2. Na barra lateral, clique no **T** de **Tagmar** e escolha **Tesouro do Grupo** no fim da coluna, abaixo do atalho de criação de personagens quando ele estiver disponível. Se o agrupamento estiver desativado, abra o baú nas ferramentas de tokens ou clique em **Tesouro** na aba **Pertences** da ficha.
3. Como mestre, crie um baú e escolha o acesso. A engrenagem permite trocar o nome, definir o acesso e ajustar o saldo para preparar espólios. Esse ajuste substitui o saldo, sem debitar fichas.
4. Escolha a ficha para as transferências por botão. Ao arrastar um item, a ficha de origem ou destino é a da própria janela.

## Movimentações

- Arraste itens da ficha do diretório de atores para o baú ou do baú para a ficha aberta. Escolha a quantidade e confirme. Use a ficha original para tokens desvinculados.
- Pertences idênticos se juntam. Armas, defesas, armas de guerra e transportes ficam separados. A defesa transferida chega desequipada. Mover um transporte não transfere sua carga.
- O mestre pode copiar itens do diretório ou de compêndios. Um modelo de pertence com quantidade zero fornece uma unidade. O original permanece no acervo.
- **Depositar** tira moedas da ficha selecionada. **Retirar** faz o caminho de volta.
- **Dividir moedas** distribui o saldo entre as fichas de personagem marcadas, incluindo as que estiverem fora do filtro de busca. Confira a prévia. Cada moeda é dividida separadamente e o resto fica no baú. Nenhuma moeda é convertida.
- O histórico guarda as 80 movimentações mais recentes, com nome de usuário e data.

## Acesso e armazenamento

Cada baú é um ator do tipo Inventario no próprio mundo. Não exclua esse ator para manter o conteúdo. Os itens ficam incorporados nele. O saldo e o histórico ficam em flags.world.tagmarTesouro. Faça backup do mundo antes de atualizar.

O mestre cria baús, ajusta saldos e divide moedas. Jogadores movimentam somente fichas que controlam e dependem de um mestre conectado. A solicitação segue como mensagem privada e a resposta aparece no mesmo cartão. O acesso de cada baú pode ser grupo, só depositar, só consultar ou só o mestre.

Os baús pertencem ao mundo. Nenhum módulo adicional é necessário.
