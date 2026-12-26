import { LegalH, LegalPage } from '@/components/legal-page';
import { LEGAL, claims_contact } from '@/lib/legal';

export default function page() {
  return (
    <LegalPage title="реквизиты и сведения о продавце">
      <p>
        Сайт {LEGAL.site} принадлежит и используется для продажи напитков и сопутствующих товаров общественного питания.
      </p>
      <LegalH>продавец</LegalH>
      <p>{LEGAL.seller}</p>
      <p>ИНН: {LEGAL.inn}</p>
      <p>ОГРНИП: {LEGAL.ogrnip}</p>
      <p>Юридический адрес: {LEGAL.legal_address}</p>
      <p>Адрес точки продаж: {LEGAL.shop_address}</p>
      <p>
        Телефон:{' '}
        <a href={`tel:${LEGAL.phone_tel}`} className="underline">
          {LEGAL.phone}
        </a>
      </p>
      {LEGAL.email ? (
        <p>
          Электронная почта для обращений и претензий:{' '}
          <a href={`mailto:${LEGAL.email}`} className="underline">
            {LEGAL.email}
          </a>
        </p>
      ) : null}
      <LegalH>претензии</LegalH>
      <p>
        Претензию можно направить по {claims_contact()}. В обращении
        укажите номер заказа, дату и суть требования. Ответ направляется в сроки, установленные законом о защите прав
        потребителей.
      </p>
      <LegalH>режим работы</LegalH>
      <p>Актуальные часы работы точки указаны на сайте при выборе точки продаж.</p>
    </LegalPage>
  );
}
