-- PSICOSE — endurecimento (D-74). PREPARADA, NÃO APLICADA: aplicar no staging só com autorização do proprietário (PT-22).
-- Função de gatilho com search_path fixo: impede que um objeto homônimo em outro schema seja usado no lugar do esperado
-- (alerta "function_search_path_mutable" do Supabase). Não muda o comportamento: a função só lança a exceção.
alter function public.psicose_registro_imutavel() set search_path = '';
