# Veto

Dois capitães alternam seis vetos em uma melhor de um de Counter-Strike 2. O mapa restante é o mapa da partida. O Veto usa React, Vite, Express, Firebase Authentication anônimo e Cloud Firestore.

## Rodar no Windows

Abra o PowerShell na pasta que contém `package.json`. Use Node.js 22 LTS (22.12 ou posterior) ou 24 LTS e JDK 21. Confira com `node --version` e `java -version`. Se o JDK 21 acabou de ser instalado, abra um novo PowerShell. Se o Java 8 continuar aparecendo e o Microsoft OpenJDK 21 estiver instalado, ajuste o PATH deste terminal:

```powershell
$vetoJdk = Get-ChildItem "$env:ProgramFiles\Microsoft" -Directory -Filter 'jdk-21*' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$env:Path = "$($vetoJdk.FullName)\bin;$env:Path"
java -version
```

Instale as dependências uma vez com `npm.cmd ci`. Inicie os emuladores, o Express e o Vite com o comando abaixo:

```powershell
npm.cmd run dev
```

Abra [http://localhost:5173](http://localhost:5173) no notebook. A primeira execução pode precisar de internet para baixar o emulador Firestore. As salas locais ficam disponíveis até encerrar os emuladores com Ctrl+C.

## Apresentar com dois dispositivos

1. Conecte o notebook e o celular à mesma rede Wi-Fi privada. No notebook, rode `ipconfig` e procure o **Endereço IPv4** do adaptador Wi-Fi. No celular, abra `http://IP-DO-NOTEBOOK:5173` substituindo pelo IPv4 encontrado.
2. O celular chega ao Authentication na porta TCP 9099 e ao Firestore na 8080, sempre no IPv4 do notebook. O Vite recebe `/api` na 5173 e encaminha para o Express no próprio notebook. Em uma rede de confiança, confira nas propriedades do Wi-Fi se o perfil do Windows está como **Privado**. Se o Windows pedir permissão para Node.js ou Java, marque **Redes privadas**. Se a rede isolar os aparelhos, use uma rede que permita comunicação entre eles.
3. No notebook, crie a sala com o nome do time A. No celular, selecione **Entrar com código** e informe o código da sala e o nome do time B. Se a cópia automática estiver indisponível no HTTP local, selecione ou digite o código mostrado na sala de espera.
4. No notebook selecione **Mirage** e confirme em **Vetar Mirage**. No celular, confira que Mirage mostra o time A e que o turno passou para você. A cada turno, o capitão pode trocar a seleção até confirmar. Depois de seis vetos, confira o resultado e o histórico nas duas telas.
5. Para testar a retomada, atualize a página antes do fim no mesmo navegador e no mesmo endereço. A identidade anônima e o código ficam salvos nesse navegador. Para ensaiar só no notebook, use dois perfis de navegador ou uma janela normal e outra InPrivate/anônima.

## Executar os testes

```powershell
npm.cmd test
npm.cmd run build
```

Com `npm.cmd run dev` aberto em outro terminal, execute `npm.cmd run test:integration`. Esse teste usa identidades anônimas reais dos emuladores, chama o Express, acompanha a sala pelo SDK cliente e verifica as regras do Firestore. O emulador usa o projeto de demonstração `demo-veto`.

## Conectar ao seu Firebase

1. No console Firebase, crie ou selecione seu projeto, registre um app Web, habilite o provedor **Anônimo** em Authentication e crie o banco Cloud Firestore.
2. Execute `Copy-Item .env.example .env`. Nos campos `VITE_`, copie apenas `projectId`, `apiKey`, `appId` e `authDomain` da configuração pública do app Web. O Vite inclui esses valores no JavaScript do navegador.
3. Para o Express, defina `FIREBASE_PROJECT_ID` com o mesmo ID. Configure as credenciais privadas do Admin SDK por Application Default Credentials. Se usar um JSON de conta de serviço, guarde-o fora da pasta do projeto e defina `GOOGLE_APPLICATION_CREDENTIALS` com seu caminho absoluto. Mantenha o JSON privado e fora dos campos `VITE_`.
4. Com o Firebase CLI autenticado, aplique as regras ao projeto escolhido com `npx.cmd firebase deploy --only firestore:rules --project SEU_ID`. Esse passo altera as regras do banco indicado. Se ele já atende outros apps, integre as regras da coleção `rooms` às regras existentes antes de aplicar.
5. Execute `npm.cmd run build` após configurar o `.env`, depois `npm.cmd start`. O Express serve o build e a API em [http://localhost:3001](http://localhost:3001). `npm.cmd run dev` continua usando os emuladores.

Referências oficiais do Firebase. [Configuração do app Web](https://firebase.google.com/docs/web/setup), [Authentication anônimo](https://firebase.google.com/docs/auth/web/anonymous-auth), [credenciais do Admin SDK](https://firebase.google.com/docs/admin/setup) e [regras do Firestore](https://firebase.google.com/docs/firestore/security/get-started).
