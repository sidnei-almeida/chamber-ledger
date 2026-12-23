"""Short names for ministries, the names by which ministers are known, and what the portal does not tell about them."""

from datetime import date

MINISTRIES = {
    "Advocacia-Geral da União": ("AGU", "Attorney General"),
    "Banco Central do Brasil - Orçamento Fiscal e Seguridade Social": ("Banco Central", "Central Bank"),
    "Controladoria-Geral da União": ("CGU", "Comptroller General"),
    "Defensoria Pública da União": ("Defensoria Pública", "Public Defender"),
    "Ministério Público da União": ("Ministério Público", "Public Prosecutor"),
    "Ministério da Agricultura e Pecuária": ("Agricultura", "Agriculture"),
    "Ministério da Ciência, Tecnologia e Inovação": ("Ciência e Tecnologia", "Science and Technology"),
    "Ministério da Cultura": ("Cultura", "Culture"),
    "Ministério da Defesa": ("Defesa", "Defence"),
    "Ministério da Educação": ("Educação", "Education"),
    "Ministério da Fazenda": ("Fazenda", "Finance"),
    "Ministério da Gestão e da Inovação em Serviços Públicos": ("Gestão", "Public Management"),
    "Ministério da Igualdade Racial": ("Igualdade Racial", "Racial Equality"),
    "Ministério da Integração e do Desenvolvimento Regional": ("Integração Regional", "Regional Development"),
    "Ministério da Justiça e Segurança Pública": ("Justiça e Segurança", "Justice and Security"),
    "Ministério da Pesca e Aquicultura": ("Pesca", "Fisheries"),
    "Ministério da Previdência Social": ("Previdência", "Social Security"),
    "Ministério da Saúde": ("Saúde", "Health"),
    "Ministério das Cidades": ("Cidades", "Cities"),
    "Ministério das Comunicações": ("Comunicações", "Communications"),
    "Ministério das Mulheres": ("Mulheres", "Women"),
    "Ministério das Relações Exteriores": ("Relações Exteriores", "Foreign Affairs"),
    "Ministério de Minas e Energia": ("Minas e Energia", "Mines and Energy"),
    "Ministério de Portos e Aeroportos": ("Portos e Aeroportos", "Ports and Airports"),
    "Ministério do Desenvolvimento Agrário e Agricultura Familiar": ("Desenvolvimento Agrário", "Agrarian Development"),
    "Ministério do Desenvolvimento e Assistência Social, Família e Combate à Fome": ("Desenvolvimento Social", "Social Development"),
    "Ministério do Desenvolvimento, Indústria, Comércio e Serviços": ("Indústria e Comércio", "Industry and Trade"),
    "Ministério do Empreendedorismo, da Microempresa e da Empresa de Pequeno Porte": ("Empreendedorismo", "Entrepreneurship"),
    "Ministério do Esporte": ("Esporte", "Sport"),
    "Ministério do Meio Ambiente e Mudança do Clima": ("Meio Ambiente", "Environment"),
    "Ministério do Planejamento e Orçamento": ("Planejamento", "Planning"),
    "Ministério do Trabalho e Emprego": ("Trabalho", "Labour"),
    "Ministério do Turismo": ("Turismo", "Tourism"),
    "Ministério dos Direitos Humanos e Cidadania": ("Direitos Humanos", "Human Rights"),
    "Ministério dos Povos Indígenas": ("Povos Indígenas", "Indigenous Peoples"),
    "Ministério dos Transportes": ("Transportes", "Transport"),
    "Presidência da República": ("Presidência", "Presidency"),
}


def short_name(ministry: str) -> tuple[str, str]:
    """New ministries go by their official name until they get a short one here."""
    plain = ministry.removeprefix("Ministério ").removeprefix("da ").removeprefix("do ").removeprefix("das ").removeprefix("dos ").removeprefix("de ")
    return MINISTRIES.get(ministry, (plain, plain))


KNOWN_AS = {
    "GUSTAVO BEBIANNO ROCHA": "Gustavo Bebianno", "RICARDO VELEZ RODRIGUEZ": "Ricardo Vélez Rodríguez",
    "CARLOS ALBERTO DOS SANTOS CRUZ": "Santos Cruz", "FLORIANO PEIXOTO VIEIRA NETO": "Floriano Peixoto",
    "BENTO COSTA LIMA LEITE DE ALBUQUERQUE JUNIOR": "Bento Albuquerque", "FABIO SALUSTINO MESQUITA DE FARIA": "Fábio Faria",
    "CARLOS ALBERTO FRANCO FRANCA": "Carlos França", "JOAQUIM ALVARO PEREIRA LEITE": "Joaquim Leite",
    "MARCELO ANTONIO CARTAXO QUEIROGA LOPES": "Marcelo Queiroga", "MARCOS CESAR PONTES": "Marcos Pontes",
    "TEREZA CRISTINA CORREA DA COSTA DIAS": "Tereza Cristina", "PAULO ROBERTO NUNES GUEDES": "Paulo Guedes",
    "PAULO CESAR REZENDE DE CARVALHO ALVIM": "Paulo Alvim", "RICARDO DE AQUINO SALLES": "Ricardo Salles",
    "WAGNER DE CAMPOS ROSARIO": "Wagner Rosário", "DAMARES REGINA ALVES": "Damares Alves",
    "TARCISIO GOMES DE FREITAS": "Tarcísio de Freitas", "CIRO NOGUEIRA LIMA FILHO": "Ciro Nogueira",
    "LUIZ HENRIQUE MANDETTA": "Luiz Henrique Mandetta", "MARCOS MONTES CORDEIRO": "Marcos Montes",
    "ROGERIO SIMONETTI MARINHO": "Rogério Marinho", "CRISTIANE RODRIGUES BRITTO": "Cristiane Britto",
    "MARCELO SAMPAIO CUNHA FILHO": "Marcelo Sampaio", "MARCELO HENRIQUE TEIXEIRA DIAS": "Marcelo Álvaro Antônio",
    "ADOLFO SACHSIDA": "Adolfo Sachsida", "GILSON MACHADO GUIMARAES NETO": "Gilson Machado",
    "LUIZ EDUARDO RAMOS BAPTISTA PEREIRA": "Luiz Eduardo Ramos", "MILTON RIBEIRO": "Milton Ribeiro",
    "JOSE CARLOS OLIVEIRA": "José Carlos Oliveira", "VICTOR GODOY VEIGA": "Victor Godoy",
    "SERGIO FERNANDO MORO": "Sergio Moro", "CARLOS ALBERTO GOMES DE BRITO": "Carlos Brito",
    "ERNESTO HENRIQUE FRAGA ARAUJO": "Ernesto Araújo", "OSMAR GASPARINI TERRA": "Osmar Terra",
    "JOAO INACIO RIBEIRO ROMA NETO": "João Roma", "WALTER SOUZA BRAGA NETTO": "Braga Netto",
    "ONYX DORNELLES LORENZONI": "Onyx Lorenzoni", "FLAVIA CAROLINA PERES": "Flávia Arruda", "BRUNO BIANCO LEAL": "Bruno Bianco",
    "FERNANDO AZEVEDO E SILVA": "Fernando Azevedo e Silva", "ANDRE LUIZ DE ALMEIDA MENDONCA": "André Mendonça",
    "AUGUSTO HELENO RIBEIRO PEREIRA": "Augusto Heleno", "EDUARDO PAZUELLO": "Eduardo Pazuello",
    "DANIEL DE OLIVEIRA DUARTE FERREIRA": "Daniel Ferreira", "GUSTAVO HENRIQUE RIGODANZO CANUTO": "Gustavo Canuto",
    "JORGE ANTONIO DE OLIVEIRA FRANCISCO": "Jorge Oliveira", "PAULO SERGIO NOGUEIRA DE OLIVEIRA": "Paulo Sérgio Nogueira",
    "ABRAHAM BRAGANCA DE VASCONCELLOS WEINTRAUB": "Abraham Weintraub", "CELIO FARIA JUNIOR": "Célio Faria Júnior",
    "NELSON LUIZ SPERLE TEICH": "Nelson Teich", "JOSE LEVI MELLO DO AMARAL JUNIOR": "José Levi",
    "MAURO LUIZ IECKER VIEIRA": "Mauro Vieira", "CELSO SABINO DE OLIVEIRA": "Celso Sabino",
    "LUCIANA BARBOSA DE OLIVEIRA SANTOS": "Luciana Santos", "JOSE WELLINGTON BARROSO DE ARAUJO DIAS": "Wellington Dias",
    "ANDRE LUIZ CARVALHO RIBEIRO": "André Fufuca", "LUIZ PAULO TEIXEIRA FERREIRA": "Paulo Teixeira",
    "ALEXANDRE ROCHA SANTOS PADILHA": "Alexandre Padilha", "CARLOS HENRIQUE BAQUETA FAVARO": "Carlos Fávaro",
    "CAMILO SOBREIRA DE SANTANA": "Camilo Santana", "MARCIA HELENA CARVALHO LOPES": "Márcia Lopes",
    "MARGARETH MENEZES DA PURIFICACAO COSTA": "Margareth Menezes", "ANDRE CARLOS ALVES DE PAULA FILHO": "André de Paula",
    "ALEXANDRE SILVEIRA DE OLIVEIRA": "Alexandre Silveira", "VINICIUS MARQUES DE CARVALHO": "Vinícius Marques de Carvalho",
    "ESTHER DWECK": "Esther Dweck", "NISIA VERONICA TRINDADE LIMA": "Nísia Trindade", "FREDERICO DE SIQUEIRA FILHO": "Frederico de Siqueira Filho",
    "JOSE JUSCELINO DOS SANTOS REZENDE FILHO": "Juscelino Filho", "SONIA BONE DE SOUSA SILVA SANTOS": "Sônia Guajajara",
    "JADER FONTENELLE BARBALHO FILHO": "Jader Filho", "MARIA OSMARINA MARINA DA SILVA VAZ DE LIMA": "Marina Silva",
    "SILVIO SERAFIM COSTA FILHO": "Silvio Costa Filho", "MARCIO LUIZ FRANCA GOMES": "Márcio França",
    "JORGE RODRIGO ARAUJO MESSIAS": "Jorge Messias", "ANTONIO WALDEZ GOES DA SILVA": "Waldez Góes",
    "ANIELLE FRANCISCO DA SILVA": "Anielle Franco", "LUIZ MARINHO": "Luiz Marinho",
    "JOSE RENAN VASCONCELOS CALHEIROS FILHO": "Renan Filho", "RUI COSTA DOS SANTOS": "Rui Costa",
    "SILVIO LUIZ DE ALMEIDA": "Silvio Almeida", "APARECIDA GONCALVES": "Cida Gonçalves", "SIMONE NASSAR TEBET": "Simone Tebet",
    "MACAE MARIA EVARISTO DOS SANTOS": "Macaé Evaristo", "MARCIO COSTA MACEDO": "Márcio Macêdo",
    "WOLNEY QUEIROZ MACIEL": "Wolney Queiroz", "JOSE MUCIO MONTEIRO FILHO": "José Múcio", "CARLOS ROBERTO LUPI": "Carlos Lupi",
    "GUSTAVO COSTA FELICIANO": "Gustavo Feliciano", "DARIO CARNEVALLI DURIGAN": "Dario Durigan", "SIDONIO CARDOSO PALMEIRA": "Sidônio Palmeira",
    "FERNANDO HADDAD": "Fernando Haddad", "MARCOS ANTONIO AMARO DOS SANTOS": "Marcos Amaro", "GUILHERME CASTRO BOULOS": "Guilherme Boulos",
    "RIVETLA EDIPO ARAUJO CRUZ": "Édipo Araújo", "MARCIO FERNANDO ELIAS ROSA": "Márcio Elias Rosa",
    "JOAO PAULO RIBEIRO CAPOBIANCO": "João Paulo Capobianco", "LUIZ HENRIQUE ELOY AMADO": "Eloy Terena",
    "PAULO ROBERTO SEVERO PIMENTA": "Paulo Pimenta", "ANTONIO VLADIMIR MOURA LIMA": "Vladimir Lima",
    "JANINE MELLO DOS SANTOS": "Janine Mello", "GEORGE ANDRE PALERMO SANTORO": "George Santoro",
    "WELLINGTON CESAR LIMA E SILVA": "Wellington César Lima e Silva", "RACHEL BARROS DE OLIVEIRA": "Rachel Barros",
    "TOME BARROS MONTEIRO DA FRANCA": "Tomé Franca", "FERNANDA MACHIAVELI MORAO DE OLIVEIRA": "Fernanda Machiaveli",
    "ENRIQUE RICARDO LEWANDOWSKI": "Ricardo Lewandowski", "JOSE NOBRE GUIMARAES": "José Guimarães", "GLEISI HELENA HOFFMANN": "Gleisi Hoffmann",
    "ANA BEATRIZ MOSER": "Ana Moser", "LEONARDO OSVALDO BARCHINI ROSA": "Leonardo Barchini", "FLAVIO DINO DE CASTRO E COSTA": "Flávio Dino",
    "DANIELA MOTE DE SOUZA CARNEIRO": "Daniela Carneiro", "PAULO HENRIQUE PERNA CORDEIRO": "Paulo Henrique Cordeiro",
    "PAULO HENRIQUE RODRIGUES PEREIRA": "Paulo Henrique Pereira", "BRUNO MORETTI": "Bruno Moretti", "MIRIAM APARECIDA BELCHIOR": "Miriam Belchior",
    "MARCO EDSON GONCALVES DIAS": "Gonçalves Dias", "LAERCIO PORTELA DELGADO": "Laércio Portela", "FRANCISCO TADEU BARBOSA DE ALENCAR": "Tadeu Alencar",
}

# Days in office of those whom the portal does not mark as ministers in every trip.
IN_OFFICE = {
    # There was no mark before August. The first four had left by then, and Jorge Oliveira worked in
    # the Presidency before becoming a minister.
    2019: {
        "GUSTAVO BEBIANNO ROCHA": (date(2019, 1, 1), date(2019, 2, 18)),
        "RICARDO VELEZ RODRIGUEZ": (date(2019, 1, 1), date(2019, 4, 8)),
        "CARLOS ALBERTO DOS SANTOS CRUZ": (date(2019, 1, 1), date(2019, 6, 13)),
        "FLORIANO PEIXOTO VIEIRA NETO": (date(2019, 2, 18), date(2019, 6, 21)),
        "JORGE ANTONIO DE OLIVEIRA FRANCISCO": (date(2019, 6, 21), date(2019, 12, 31)),
    },
    # In office all year, but not marked in their first trips.
    2023: dict.fromkeys(
        ("MAURO LUIZ IECKER VIEIRA", "MARCIO COSTA MACEDO", "CARLOS ROBERTO LUPI"), (date(2023, 1, 1), date(2023, 12, 31)),
    ),
    # Worked in the ministry before leading it for 18 days.
    2026: {"FRANCISCO TADEU BARBOSA DE ALENCAR": (date(2026, 4, 3), date(2026, 4, 21))},
}

# Ministries carry today's names in the portal, in old years too. These ministers led one with another name.
ECONOMY, INFRASTRUCTURE = ("Economia", "Economy"), ("Infraestrutura", "Infrastructure")
CITIZENSHIP, REGIONAL = ("Cidadania", "Citizenship"), ("Desenvolvimento Regional", "Regional Development")
RIGHTS = ("Mulher, Família e Direitos Humanos", "Women, Family and Human Rights")
LED = {
    "PAULO ROBERTO NUNES GUEDES": ECONOMY,
    "TARCISIO GOMES DE FREITAS": INFRASTRUCTURE, "MARCELO SAMPAIO CUNHA FILHO": INFRASTRUCTURE,
    "OSMAR GASPARINI TERRA": CITIZENSHIP, "ONYX DORNELLES LORENZONI": CITIZENSHIP, "JOAO INACIO RIBEIRO ROMA NETO": CITIZENSHIP,
    "GUSTAVO HENRIQUE RIGODANZO CANUTO": REGIONAL, "ROGERIO SIMONETTI MARINHO": REGIONAL, "DANIEL DE OLIVEIRA DUARTE FERREIRA": REGIONAL,
    "DAMARES REGINA ALVES": RIGHTS, "CRISTIANE RODRIGUES BRITTO": RIGHTS,
    "JOSE CARLOS OLIVEIRA": ("Trabalho e Previdência", "Labour and Social Security"),
}
# What `executive.JOINED_LATER` takes from two ministries.
WITHOUT = {
    "Ministério da Defesa": ("sem as Forças Armadas", "without the armed forces"),
    "Ministério das Relações Exteriores": ("sem o Itamaraty", "without the foreign service"),
}
